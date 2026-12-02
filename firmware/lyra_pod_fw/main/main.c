/* LYRA pod firmware 0.2: BMI270 -> ESP32-S3 -> BLE (protocol v1). EXPERIMENTAL research prototype, not a medical
 * device. This build streams real BMI270 measurements and device status. It runs no event detector: the MyoWare
 * ENV path and the trained forests are not integrated yet, so it never reports a possible event. */
#include "driver/i2c_master.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs.h"
#include "nvs_flash.h"

#include "lyra_fw.h"

#define STATUS_PERIOD_MS 5000

static const char *TAG = "lyra";

/* Logical device id: random, generated once and kept in NVS. Survives reflashing the app, not an NVS erase. */
static uint32_t device_id(void) {
    nvs_handle_t h;
    uint32_t id = 0;
    if (nvs_open("lyra", NVS_READWRITE, &h) != ESP_OK) return 0;
    if (nvs_get_u32(h, "device_id", &id) != ESP_OK || id == 0) {
        id = esp_random() | 1u;
        nvs_set_u32(h, "device_id", id);
        nvs_commit(h);
    }
    nvs_close(h);
    return id;
}

void app_main(void) {
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    ESP_ERROR_CHECK(err);
    const uint32_t id = device_id();
    ESP_LOGI(TAG, "LYRA pod firmware %d.%d.%d, device id %08lX", LYRA_FW_MAJOR, LYRA_FW_MINOR, LYRA_FW_PATCH, (unsigned long)id);

    i2c_master_bus_handle_t bus;
    const i2c_master_bus_config_t bus_cfg = {
        .i2c_port = I2C_NUM_0, .sda_io_num = CONFIG_LYRA_I2C_SDA_GPIO, .scl_io_num = CONFIG_LYRA_I2C_SCL_GPIO,
        .clk_source = I2C_CLK_SRC_DEFAULT, .glitch_ignore_cnt = 7, .flags.enable_internal_pullup = true,
    };
    ESP_ERROR_CHECK(i2c_new_master_bus(&bus_cfg, &bus));

    imu_start(bus);
    const bool gauge = fuel_gauge_init(bus);
    const uint8_t flags = (imu_health() != IMU_NOT_FOUND ? LYRA_SENSOR_IMU : 0) | (gauge ? LYRA_SENSOR_FUEL_GAUGE : 0);

    uint8_t event[LYRA_BLE_EVENT_STATUS_LEN];
    lyra_ble_pack_event_status(event, LYRA_ORIGIN_HARDWARE, 0, 0 /* IDLE */, LYRA_CANCEL_NONE, 0,
                               imu_health() == IMU_OK ? 2 : 0);
    ble_set_event_status(event);
    ble_start(id, flags);

    uint16_t heartbeat = 0;
    for (;;) {
        uint8_t pct = 0, status[LYRA_BLE_DEVICE_STATUS_LEN];
        uint16_t mv = 0;
        if (!fuel_gauge_read(&pct, &mv)) pct = 0, mv = 0; /* battery_mv 0 = no reading; the app hides the battery */
        const imu_health_t h = imu_health();
        const uint8_t imu_q = h == IMU_OK ? 0 /* VALID */ : h == IMU_READ_ERRORS ? 2 /* INVALID */ : 3 /* MISSING */;
        lyra_ble_pack_device_status(status, LYRA_ORIGIN_HARDWARE, pct, mv, 3 /* EMG MISSING: not sampled */, imu_q,
                                    heartbeat++, (uint32_t)(esp_timer_get_time() / 1000000));
        ble_send_status(status);
        vTaskDelay(pdMS_TO_TICKS(STATUS_PERIOD_MS));
    }
}
