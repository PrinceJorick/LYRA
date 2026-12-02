/* MAX17048 fuel gauge: VCELL (0x02, 78.125 uV/LSB) and SOC (0x04, 1/256 %/LSB). Optional: absent = no battery data. */
#include "driver/i2c_master.h"
#include "esp_log.h"

#include "lyra_fw.h"

#define MAX17048_ADDR 0x36
#define REG_VCELL 0x02
#define REG_SOC 0x04

static const char *TAG = "fuel";
static i2c_master_dev_handle_t s_dev;

static bool read16(uint8_t reg, uint16_t *out) {
    uint8_t b[2];
    if (s_dev == NULL || i2c_master_transmit_receive(s_dev, &reg, 1, b, 2, 50) != ESP_OK) return false;
    *out = (uint16_t)((b[0] << 8) | b[1]);
    return true;
}

bool fuel_gauge_init(void *bus) {
    if (i2c_master_probe((i2c_master_bus_handle_t)bus, MAX17048_ADDR, 50) != ESP_OK) {
        ESP_LOGW(TAG, "MAX17048 not found at 0x36: battery level will not be reported");
        return false;
    }
    const i2c_device_config_t cfg = {.dev_addr_length = I2C_ADDR_BIT_LEN_7, .device_address = MAX17048_ADDR, .scl_speed_hz = 400000};
    return i2c_master_bus_add_device((i2c_master_bus_handle_t)bus, &cfg, &s_dev) == ESP_OK;
}

bool fuel_gauge_read(uint8_t *percent, uint16_t *mv) {
    uint16_t vcell, soc;
    if (!read16(REG_VCELL, &vcell) || !read16(REG_SOC, &soc)) return false;
    const uint32_t uv = (uint32_t)vcell * 78125u / 1000u;
    *mv = (uint16_t)(uv / 1000u);
    const unsigned pct = soc >> 8;
    *percent = (uint8_t)(pct > 100 ? 100 : pct); /* the SOC register can read slightly above 100 % when full */
    return *mv > 0;
}
