/* Shared state of the LYRA pod firmware (see firmware/README.md). Single connection, single stream. */
#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "lyra_ble.h"

#define LYRA_FW_MAJOR 0
#define LYRA_FW_MINOR 2
#define LYRA_FW_PATCH 0

#define LYRA_IMU_ODR_HZ 25    /* the rate the detector was trained at */
#define LYRA_ACCEL_RANGE_G 8  /* +-8 g */
#define LYRA_GYRO_RANGE_DPS 1000

/* imu.c: BMI270 on I2C, polled at LYRA_IMU_ODR_HZ by its own task. */
typedef enum { IMU_NOT_FOUND = 0, IMU_OK, IMU_READ_ERRORS } imu_health_t;
void imu_start(void *i2c_bus);
imu_health_t imu_health(void);
void imu_stream(bool on); /* the next sample after on=true has index 0 */

/* fuel_gauge.c: MAX17048 on the same bus. Returns false when the gauge is absent or a read fails. */
bool fuel_gauge_init(void *i2c_bus);
bool fuel_gauge_read(uint8_t *percent, uint16_t *mv);

/* ble_gatt.c */
void ble_start(uint32_t device_id, uint8_t sensor_flags);
bool ble_streaming(void);
uint16_t ble_max_samples_per_packet(void); /* 0 when the ATT MTU is too small for one sample */
/* Sends one telemetry packet; false if not connected/subscribed or the stack had no buffer (samples lost). */
bool ble_send_imu(const uint8_t *packet, int len);
void ble_send_status(const uint8_t status[LYRA_BLE_DEVICE_STATUS_LEN]);
void ble_set_event_status(const uint8_t event[LYRA_BLE_EVENT_STATUS_LEN]);
