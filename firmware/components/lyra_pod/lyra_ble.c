/* lyra_ble.c: see lyra_ble.h. Field order and sizes follow ble.py FORMAT strings:
 * DeviceStatus "<BBBHBBHI", EventStatus "<BBHBBIB", DeviceConfig "<BBHBHHB", PhoneCommand "<BBBH",
 * DeviceInfo "<BBBBBBIBBHB", ImuTelemetry "<BBHIIBBB" + n x "<hhhhhh". */
#include "lyra_ble.h"

#include <stddef.h>

static uint8_t *put16(uint8_t *p, uint16_t v) {
    p[0] = (uint8_t)(v & 0xFF);
    p[1] = (uint8_t)(v >> 8);
    return p + 2;
}

static uint8_t *put32(uint8_t *p, uint32_t v) {
    p[0] = (uint8_t)(v & 0xFF);
    p[1] = (uint8_t)((v >> 8) & 0xFF);
    p[2] = (uint8_t)((v >> 16) & 0xFF);
    p[3] = (uint8_t)(v >> 24);
    return p + 4;
}

static uint16_t get16(const uint8_t *p) { return (uint16_t)(p[0] | (p[1] << 8)); }

static int origin_ok(uint8_t o) { return o == LYRA_ORIGIN_HARDWARE || o == LYRA_ORIGIN_SIMULATED; }

int lyra_ble_pack_device_status(uint8_t out[LYRA_BLE_DEVICE_STATUS_LEN], uint8_t origin, uint8_t battery_percent,
                                uint16_t battery_mv, uint8_t emg_quality, uint8_t imu_quality, uint16_t heartbeat_seq,
                                uint32_t uptime_s) {
    uint8_t *p = out;
    if (out == NULL || !origin_ok(origin) || battery_percent > 100 || emg_quality > 4 || imu_quality > 4) return -1;
    *p++ = LYRA_BLE_VERSION;
    *p++ = origin;
    *p++ = battery_percent;
    p = put16(p, battery_mv);
    *p++ = emg_quality;
    *p++ = imu_quality;
    p = put16(p, heartbeat_seq);
    put32(p, uptime_s);
    return 0;
}

int lyra_ble_pack_event_status(uint8_t out[LYRA_BLE_EVENT_STATUS_LEN], uint8_t origin, uint16_t event_id,
                               uint8_t state, uint8_t cancellation, uint32_t timestamp_s, uint8_t available_modalities) {
    uint8_t *p = out;
    if (out == NULL || !origin_ok(origin) || state > 3 || cancellation > 2 || available_modalities > 3) return -1;
    *p++ = LYRA_BLE_VERSION;
    *p++ = origin;
    p = put16(p, event_id);
    *p++ = state;
    *p++ = cancellation;
    p = put32(p, timestamp_s);
    *p = available_modalities;
    return 0;
}

int lyra_ble_unpack_phone_command(const uint8_t *in, int len, lyra_ble_command *out) {
    if (in == NULL || out == NULL || len != LYRA_BLE_PHONE_COMMAND_LEN || in[0] != LYRA_BLE_VERSION || !origin_ok(in[1]) ||
        in[2] < LYRA_COMMAND_CANCEL_EVENT || in[2] > LYRA_COMMAND_STOP_IMU_STREAM)
        return -1;
    out->origin = in[1];
    out->command = in[2];
    out->event_id = get16(in + 3);
    return 0;
}

int lyra_ble_unpack_device_config(const uint8_t *in, int len, lyra_ble_config *out) {
    lyra_ble_config c;
    if (in == NULL || out == NULL || len != LYRA_BLE_DEVICE_CONFIG_LEN || in[0] != LYRA_BLE_VERSION || !origin_ok(in[1]))
        return -1;
    c.origin = in[1];
    c.emg_rate_hz = get16(in + 2);
    c.imu_odr_hz = in[4];
    c.window_ms = get16(in + 5);
    c.step_ms = get16(in + 7);
    c.countdown_s = in[9];
    if (c.emg_rate_hz < 1 || c.window_ms < 1 || c.step_ms < 1 || c.step_ms > c.window_ms ||
        (c.imu_odr_hz != 25 && c.imu_odr_hz != 50) || c.countdown_s < 7 || c.countdown_s > 10)
        return -1;
    *out = c;
    return 0;
}

int lyra_ble_pack_device_info(uint8_t out[LYRA_BLE_DEVICE_INFO_LEN], uint8_t origin, uint8_t fw_major, uint8_t fw_minor,
                              uint8_t fw_patch, uint8_t hw_rev, uint32_t device_id, uint8_t imu_odr_hz,
                              uint8_t accel_range_g, uint16_t gyro_range_dps, uint8_t sensor_flags) {
    uint8_t *p = out;
    if (out == NULL || !origin_ok(origin) || sensor_flags > 7) return -1;
    *p++ = LYRA_BLE_VERSION;
    *p++ = origin;
    *p++ = fw_major;
    *p++ = fw_minor;
    *p++ = fw_patch;
    *p++ = hw_rev;
    p = put32(p, device_id);
    *p++ = imu_odr_hz;
    *p++ = accel_range_g;
    p = put16(p, gyro_range_dps);
    *p = sensor_flags;
    return 0;
}

static int within(int v, int limit) { return v >= -limit && v <= limit; }

int lyra_ble_pack_imu(uint8_t *out, int out_len, uint8_t origin, uint16_t seq, uint32_t first_index, uint32_t t0_ms,
                      uint8_t odr_hz, uint8_t status, const lyra_ble_imu_sample *samples, int count) {
    const int len = LYRA_BLE_IMU_HEADER_LEN + count * LYRA_BLE_IMU_SAMPLE_LEN;
    uint8_t *p = out;
    if (out == NULL || samples == NULL || !origin_ok(origin) || count < 1 || count > LYRA_BLE_IMU_MAX_SAMPLES ||
        out_len < len || odr_hz == 0 || status > 3)
        return -1;
    for (int i = 0; i < count; i++)
        for (int k = 0; k < 3; k++)
            if (!within(samples[i].acc_mg[k], LYRA_BLE_ACCEL_LIMIT_MG) || !within(samples[i].gyr_ddps[k], LYRA_BLE_GYRO_LIMIT_DDPS))
                return -1;
    *p++ = LYRA_BLE_VERSION;
    *p++ = origin;
    p = put16(p, seq);
    p = put32(p, first_index);
    p = put32(p, t0_ms);
    *p++ = odr_hz;
    *p++ = (uint8_t)count;
    *p++ = status;
    for (int i = 0; i < count; i++) {
        for (int k = 0; k < 3; k++) p = put16(p, (uint16_t)samples[i].acc_mg[k]);
        for (int k = 0; k < 3; k++) p = put16(p, (uint16_t)samples[i].gyr_ddps[k]);
    }
    return len;
}
