/* BMI270 acquisition: polled at LYRA_IMU_ODR_HZ (the espressif/bmi270 driver has no data-ready interrupt or FIFO),
 * converted to wire units (mg, 0.1 deg/s) and batched into protocol-v1 telemetry packets while streaming.
 * Only real readings are sent: a failed read is skipped (the sample index still advances, so the phone sees the
 * gap) and never replaced or interpolated. Repeated failures trigger a re-initialisation of the sensor. */
#include <math.h>

#include "bmi270.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#include "lyra_fw.h"

#define PERIOD_MS (1000 / LYRA_IMU_ODR_HZ)
#define REINIT_AFTER_FAILURES 10
#define REINIT_EVERY_MS 2000

static const char *TAG = "imu";
static i2c_master_bus_handle_t s_bus;
static bmi270_handle_t *s_dev;
static volatile imu_health_t s_health = IMU_NOT_FOUND;
static volatile bool s_stream_req, s_streaming;

static bool sensor_init(void) {
    if (s_dev) {
        bmi270_delete(s_dev);
        s_dev = NULL;
    }
    const bmi270_driver_config_t drv = {.addr = CONFIG_LYRA_BMI270_ADDR, .interface = BMI270_USE_I2C, .i2c_bus = s_bus};
    const bmi270_config_t meas = {.acce_odr = BMI270_ACC_ODR_25_HZ, .acce_range = BMI270_ACC_RANGE_8_G,
                                  .gyro_odr = BMI270_GYR_ODR_25_HZ, .gyro_range = BMI270_GYR_RANGE_1000_DPS};
    uint8_t id = 0;
    if (bmi270_create(&drv, &s_dev) != ESP_OK || bmi270_get_chip_id(s_dev, &id) != ESP_OK || id != BMI270_CHIP_ID ||
        bmi270_start(s_dev, &meas) != ESP_OK) {
        ESP_LOGE(TAG, "BMI270 init failed at 0x%02x (chip id 0x%02x, expected 0x%02x)", CONFIG_LYRA_BMI270_ADDR, id, BMI270_CHIP_ID);
        if (s_dev) bmi270_delete(s_dev);
        s_dev = NULL;
        return false;
    }
    ESP_LOGI(TAG, "BMI270 ready: %d Hz, +-%d g, +-%d deg/s", LYRA_IMU_ODR_HZ, LYRA_ACCEL_RANGE_G, LYRA_GYRO_RANGE_DPS);
    return true;
}

static int16_t to_wire(float v, float scale, int limit) {
    const float x = roundf(v * scale);
    return (int16_t)(x > limit ? limit : x < -limit ? -limit : x); /* only reachable on a corrupt read */
}

static bool read_sample(lyra_ble_imu_sample *s) {
    float ax, ay, az, gx, gy, gz;
    if (s_dev == NULL || bmi270_get_acce_data(s_dev, &ax, &ay, &az) != ESP_OK ||
        bmi270_get_gyro_data(s_dev, &gx, &gy, &gz) != ESP_OK)
        return false;
    if (!isfinite(ax) || !isfinite(ay) || !isfinite(az) || !isfinite(gx) || !isfinite(gy) || !isfinite(gz)) return false;
    s->acc_mg[0] = to_wire(ax, 1000.f, LYRA_BLE_ACCEL_LIMIT_MG);
    s->acc_mg[1] = to_wire(ay, 1000.f, LYRA_BLE_ACCEL_LIMIT_MG);
    s->acc_mg[2] = to_wire(az, 1000.f, LYRA_BLE_ACCEL_LIMIT_MG);
    s->gyr_ddps[0] = to_wire(gx, 10.f, LYRA_BLE_GYRO_LIMIT_DDPS);
    s->gyr_ddps[1] = to_wire(gy, 10.f, LYRA_BLE_GYRO_LIMIT_DDPS);
    s->gyr_ddps[2] = to_wire(gz, 10.f, LYRA_BLE_GYRO_LIMIT_DDPS);
    return true;
}

static void imu_task(void *arg) {
    lyra_ble_imu_sample batch[LYRA_BLE_IMU_MAX_SAMPLES];
    uint8_t packet[LYRA_BLE_IMU_MAX_LEN];
    int n = 0, failures = 0;
    uint32_t index = 0, first_index = 0, t0_ms = 0;
    uint16_t seq = 0;
    uint8_t status = 0;
    int64_t last_reinit_ms = 0;
    TickType_t wake = xTaskGetTickCount();

    for (;;) {
        vTaskDelayUntil(&wake, pdMS_TO_TICKS(PERIOD_MS));
        const uint32_t now_ms = (uint32_t)(esp_timer_get_time() / 1000);

        if (s_stream_req != s_streaming) { /* (re)start: fresh index and sequence, empty batch */
            s_streaming = s_stream_req;
            n = 0;
            index = 0;
            seq = 0;
            status = 0;
        }
        if (s_health == IMU_NOT_FOUND || failures >= REINIT_AFTER_FAILURES) {
            if (now_ms - last_reinit_ms >= REINIT_EVERY_MS) {
                last_reinit_ms = now_ms;
                if (sensor_init()) {
                    s_health = IMU_OK;
                    failures = 0;
                } else {
                    s_health = IMU_NOT_FOUND;
                }
            }
            if (s_health == IMU_NOT_FOUND) {
                if (s_streaming) index++, status |= LYRA_IMU_STATUS_READ_ERROR;
                continue;
            }
        }

        lyra_ble_imu_sample s;
        const bool ok = read_sample(&s);
        failures = ok ? 0 : failures + 1;
        s_health = ok ? IMU_OK : IMU_READ_ERRORS;
        if (!s_streaming) continue;

        const int per_packet = ble_max_samples_per_packet();
        if (!ok || per_packet == 0) { /* a skipped sample breaks the run: flush what is consecutive */
            status |= ok ? LYRA_IMU_STATUS_DROPPED : LYRA_IMU_STATUS_READ_ERROR; /* MTU too small to carry it */
            index++;
        } else {
            if (n == 0) {
                first_index = index;
                t0_ms = now_ms;
            }
            batch[n++] = s;
            index++;
        }
        const int limit = per_packet < LYRA_BLE_IMU_MAX_SAMPLES ? per_packet : LYRA_BLE_IMU_MAX_SAMPLES;
        if (n > 0 && (n >= limit || !ok)) {
            const int len = lyra_ble_pack_imu(packet, sizeof packet, LYRA_ORIGIN_HARDWARE, seq, first_index, t0_ms,
                                              LYRA_IMU_ODR_HZ, status, batch, n);
            if (len > 0 && ble_send_imu(packet, len)) {
                seq++;
                status = 0;
            } else {
                status |= LYRA_IMU_STATUS_DROPPED; /* lost: the next packet's index gap shows how many */
            }
            n = 0;
        }
    }
}

void imu_start(void *bus) {
    s_bus = (i2c_master_bus_handle_t)bus;
    s_health = sensor_init() ? IMU_OK : IMU_NOT_FOUND;
    xTaskCreatePinnedToCore(imu_task, "imu", 4096, NULL, 6, NULL, 1);
}

imu_health_t imu_health(void) { return s_health; }

void imu_stream(bool on) { s_stream_req = on; }
