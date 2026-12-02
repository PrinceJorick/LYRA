/* LYRA pod BLE bench firmware: the DRAFT GATT server from mlm/docs/BLE_PROTOCOL.md on a bare ESP32-S3
 * (no MyoWare, BMI270 or MAX17048 attached). It exists to test the phone link end to end.
 *
 * Every payload is marked SIMULATED: battery values are placeholders, sensor quality is MISSING, and a
 * possible event is raised by the BOOT button, never by a detector. EXPERIMENTAL research prototype,
 * not a medical device.
 *
 * BOOT button (GPIO0): idle -> simulated POSSIBLE_EVENT; during a possible event -> CANCELLED_ON_POD.
 * Phone command CANCEL_EVENT naming the current event_id -> CANCELLED_ON_PHONE; a stale id is ignored.
 * Payloads are packed by lyra_ble.c, byte-exact with the app decoder (src/services/pod/protocol.ts). */
#include <stdlib.h>
#include <string.h>

#include "driver/gpio.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "host/ble_hs.h"
#include "host/util/util.h"
#include "lyra_ble.h"
#include "nimble/nimble_port.h"
#include "nimble/nimble_port_freertos.h"
#include "nvs_flash.h"
#include "services/gap/ble_svc_gap.h"
#include "services/gatt/ble_svc_gatt.h"

#define DEVICE_NAME "LYRA Pod"
#define BOOT_BUTTON GPIO_NUM_0
#define HEARTBEAT_US (5 * 1000000LL)
#define POLL_MS 20
#define PRESS_LOCKOUT_US (300 * 1000LL) /* debounce: one action per press */
/* Placeholders: no MAX17048 is fitted. The SIMULATED origin tells the phone to label them. */
#define SIM_BATTERY_PERCENT 82
#define SIM_BATTERY_MV 3990
#define QUALITY_MISSING 3
#define STATE_IDLE 0
#define STATE_POSSIBLE_EVENT 2
#define ATT_ERR_REJECTED 0x80 /* first ATT application error: a malformed write, never applied */

#define CHECK_BLE(x)                                                \
    do {                                                            \
        int rc_ = (x);                                              \
        if (rc_ != 0) {                                             \
            ESP_LOGE(TAG, "%s failed: %d", #x, rc_);                \
            abort();                                                \
        }                                                           \
    } while (0)

static const char *TAG = "lyra_pod_ble";

static ble_uuid_any_t s_svc_uuid, s_status_uuid, s_event_uuid, s_config_uuid, s_command_uuid;
static uint16_t s_status_handle, s_event_handle;
static uint8_t s_own_addr_type;

/* Shared by the NimBLE host task (GATT access) and the app task (button, heartbeat). */
static portMUX_TYPE s_lock = portMUX_INITIALIZER_UNLOCKED;
static uint8_t s_status[LYRA_BLE_DEVICE_STATUS_LEN];
static uint8_t s_event[LYRA_BLE_EVENT_STATUS_LEN];
/* <BBHBHHB: v1, SIMULATED, ENV 50 Hz, IMU 25 Hz, window 4000 ms, step 2000 ms, countdown 10 s. */
static uint8_t s_config[LYRA_BLE_DEVICE_CONFIG_LEN] = {
    LYRA_BLE_VERSION, LYRA_ORIGIN_SIMULATED, 50, 0, 25, 0xA0, 0x0F, 0xD0, 0x07, 10,
};
static uint16_t s_event_id;
static uint8_t s_state = STATE_IDLE;
static uint16_t s_seq;

static uint32_t uptime_s(void) { return (uint32_t)(esp_timer_get_time() / 1000000); }

/* Caller holds s_lock. No sensors, so available_modalities is 0. */
static void set_event(uint8_t state, uint8_t cancellation) {
    s_state = state;
    (void)lyra_ble_pack_event_status(s_event, LYRA_ORIGIN_SIMULATED, s_event_id, state, cancellation, uptime_s(), 0);
}

static int read_value(struct ble_gatt_access_ctxt *ctxt, const uint8_t *value, size_t len) {
    uint8_t copy[LYRA_BLE_DEVICE_STATUS_LEN];
    taskENTER_CRITICAL(&s_lock);
    memcpy(copy, value, len);
    taskEXIT_CRITICAL(&s_lock);
    return os_mbuf_append(ctxt->om, copy, len) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
}

static int gatt_access(uint16_t conn_handle, uint16_t attr_handle, struct ble_gatt_access_ctxt *ctxt, void *arg) {
    const ble_uuid_t *uuid = ctxt->chr->uuid;
    if (ctxt->op == BLE_GATT_ACCESS_OP_READ_CHR) {
        if (uuid == &s_status_uuid.u) return read_value(ctxt, s_status, sizeof s_status);
        if (uuid == &s_event_uuid.u) return read_value(ctxt, s_event, sizeof s_event);
        if (uuid == &s_config_uuid.u) return read_value(ctxt, s_config, sizeof s_config);
        return BLE_ATT_ERR_UNLIKELY;
    }
    if (ctxt->op != BLE_GATT_ACCESS_OP_WRITE_CHR) return BLE_ATT_ERR_UNLIKELY;

    uint8_t in[16];
    uint16_t len = 0;
    if (OS_MBUF_PKTLEN(ctxt->om) > sizeof in || ble_hs_mbuf_to_flat(ctxt->om, in, sizeof in, &len) != 0)
        return ATT_ERR_REJECTED;

    if (uuid == &s_config_uuid.u) {
        lyra_ble_config cfg;
        if (lyra_ble_unpack_device_config(in, len, &cfg) != 0) return ATT_ERR_REJECTED;
        taskENTER_CRITICAL(&s_lock);
        memcpy(s_config, in, sizeof s_config);
        taskEXIT_CRITICAL(&s_lock);
        ESP_LOGI(TAG, "config written: countdown %u s (bench firmware stores it, nothing to apply)", cfg.countdown_s);
        return 0;
    }
    if (uuid == &s_command_uuid.u) {
        lyra_ble_command cmd;
        if (lyra_ble_unpack_phone_command(in, len, &cmd) != 0) return ATT_ERR_REJECTED;
        int cancelled = 0;
        taskENTER_CRITICAL(&s_lock);
        if (cmd.command == LYRA_COMMAND_CANCEL_EVENT && s_state == STATE_POSSIBLE_EVENT && cmd.event_id == s_event_id) {
            set_event(STATE_IDLE, LYRA_CANCEL_ON_PHONE);
            cancelled = 1;
        }
        taskEXIT_CRITICAL(&s_lock);
        ESP_LOGI(TAG, "phone cancel for event %u: %s", cmd.event_id, cancelled ? "cancelled" : "stale, ignored");
        if (cancelled) ble_gatts_chr_updated(s_event_handle); /* indicate the confirmation */
        return 0;
    }
    return BLE_ATT_ERR_UNLIKELY;
}

static const struct ble_gatt_svc_def s_services[] = {
    {
        .type = BLE_GATT_SVC_TYPE_PRIMARY,
        .uuid = &s_svc_uuid.u,
        .characteristics =
            (struct ble_gatt_chr_def[]){
                {.uuid = &s_status_uuid.u,
                 .access_cb = gatt_access,
                 .flags = BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_NOTIFY,
                 .val_handle = &s_status_handle},
                {.uuid = &s_event_uuid.u,
                 .access_cb = gatt_access,
                 .flags = BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_INDICATE,
                 .val_handle = &s_event_handle},
                {.uuid = &s_config_uuid.u, .access_cb = gatt_access, .flags = BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_WRITE},
                {.uuid = &s_command_uuid.u, .access_cb = gatt_access, .flags = BLE_GATT_CHR_F_WRITE},
                {0},
            },
    },
    {0},
};

static int gap_event(struct ble_gap_event *event, void *arg);

/* The 128-bit service UUID goes in the advertisement (phones filter scans on it); the name goes in
 * the scan response, since both do not fit in 31 bytes with the flags. */
static void advertise(void) {
    struct ble_hs_adv_fields adv = {0}, rsp = {0};
    adv.flags = BLE_HS_ADV_F_DISC_GEN | BLE_HS_ADV_F_BREDR_UNSUP;
    adv.uuids128 = &s_svc_uuid.u128;
    adv.num_uuids128 = 1;
    adv.uuids128_is_complete = 1;
    rsp.name = (const uint8_t *)DEVICE_NAME;
    rsp.name_len = strlen(DEVICE_NAME);
    rsp.name_is_complete = 1;
    struct ble_gap_adv_params params = {.conn_mode = BLE_GAP_CONN_MODE_UND, .disc_mode = BLE_GAP_DISC_MODE_GEN};
    int rc = ble_gap_adv_set_fields(&adv);
    if (rc == 0) rc = ble_gap_adv_rsp_set_fields(&rsp);
    if (rc == 0) rc = ble_gap_adv_start(s_own_addr_type, NULL, BLE_HS_FOREVER, &params, gap_event, NULL);
    if (rc != 0) ESP_LOGE(TAG, "advertising failed: %d", rc);
    else ESP_LOGI(TAG, "advertising as \"%s\"", DEVICE_NAME);
}

static int gap_event(struct ble_gap_event *event, void *arg) {
    switch (event->type) {
        case BLE_GAP_EVENT_CONNECT:
            ESP_LOGI(TAG, "phone connect %s (%d)", event->connect.status == 0 ? "ok" : "failed", event->connect.status);
            if (event->connect.status != 0) advertise();
            break;
        case BLE_GAP_EVENT_DISCONNECT:
            ESP_LOGI(TAG, "phone disconnected (reason 0x%x)", event->disconnect.reason);
            advertise();
            break;
        case BLE_GAP_EVENT_ADV_COMPLETE:
            advertise();
            break;
        case BLE_GAP_EVENT_SUBSCRIBE:
            ESP_LOGI(TAG, "subscribe: handle %u notify %d indicate %d", event->subscribe.attr_handle,
                     event->subscribe.cur_notify, event->subscribe.cur_indicate);
            break;
        default:
            break;
    }
    return 0;
}

static void on_sync(void) {
    CHECK_BLE(ble_hs_util_ensure_addr(0));
    CHECK_BLE(ble_hs_id_infer_auto(0, &s_own_addr_type));
    uint8_t addr[6] = {0};
    ble_hs_id_copy_addr(s_own_addr_type, addr, NULL);
    ESP_LOGI(TAG, "BLE address %02x:%02x:%02x:%02x:%02x:%02x", addr[5], addr[4], addr[3], addr[2], addr[1], addr[0]);
    advertise();
}

static void on_reset(int reason) { ESP_LOGW(TAG, "BLE host reset: %d", reason); }

static void host_task(void *param) {
    nimble_port_run(); /* returns only after nimble_port_stop() */
    nimble_port_freertos_deinit();
}

static void heartbeat(void) {
    taskENTER_CRITICAL(&s_lock);
    s_seq++;
    (void)lyra_ble_pack_device_status(s_status, LYRA_ORIGIN_SIMULATED, SIM_BATTERY_PERCENT, SIM_BATTERY_MV,
                                      QUALITY_MISSING, QUALITY_MISSING, s_seq, uptime_s());
    taskEXIT_CRITICAL(&s_lock);
    ble_gatts_chr_updated(s_status_handle); /* notifies a subscribed phone */
}

static void on_button(void) {
    taskENTER_CRITICAL(&s_lock);
    const int raise = s_state != STATE_POSSIBLE_EVENT;
    if (raise) {
        s_event_id = (uint16_t)(s_event_id + 1);
        if (s_event_id == 0) s_event_id = 1; /* 0 never names an event */
        set_event(STATE_POSSIBLE_EVENT, LYRA_CANCEL_NONE);
    } else {
        set_event(STATE_IDLE, LYRA_CANCEL_ON_POD);
    }
    const uint16_t id = s_event_id;
    taskEXIT_CRITICAL(&s_lock);
    ESP_LOGI(TAG, "BOOT: %s, event %u (simulated)", raise ? "possible event raised" : "cancelled on pod", id);
    ble_gatts_chr_updated(s_event_handle); /* indicates to a subscribed phone */
}

void app_main(void) {
    esp_err_t err = nvs_flash_init(); /* NimBLE keeps PHY calibration data in NVS */
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        err = nvs_flash_init();
    }
    ESP_ERROR_CHECK(err);

    /* The UUID strings in lyra_ble.h are the ones the app and lyra_mlm.ble use. */
    CHECK_BLE(ble_uuid_from_str(&s_svc_uuid, LYRA_GATT_SERVICE_UUID));
    CHECK_BLE(ble_uuid_from_str(&s_status_uuid, LYRA_GATT_DEVICE_STATUS_UUID));
    CHECK_BLE(ble_uuid_from_str(&s_event_uuid, LYRA_GATT_EVENT_STATUS_UUID));
    CHECK_BLE(ble_uuid_from_str(&s_config_uuid, LYRA_GATT_DEVICE_CONFIG_UUID));
    CHECK_BLE(ble_uuid_from_str(&s_command_uuid, LYRA_GATT_PHONE_COMMAND_UUID));

    taskENTER_CRITICAL(&s_lock);
    set_event(STATE_IDLE, LYRA_CANCEL_NONE);
    taskEXIT_CRITICAL(&s_lock);

    ESP_ERROR_CHECK(nimble_port_init());
    ble_hs_cfg.sync_cb = on_sync;
    ble_hs_cfg.reset_cb = on_reset;
    ble_svc_gap_init();
    ble_svc_gatt_init();
    CHECK_BLE(ble_gatts_count_cfg(s_services));
    CHECK_BLE(ble_gatts_add_svcs(s_services));
    CHECK_BLE(ble_svc_gap_device_name_set(DEVICE_NAME));
    nimble_port_freertos_init(host_task);
    heartbeat(); /* first status before any phone can read it; needs the host initialised */

    const gpio_config_t button = {
        .pin_bit_mask = 1ULL << BOOT_BUTTON, .mode = GPIO_MODE_INPUT, .pull_up_en = GPIO_PULLUP_ENABLE};
    ESP_ERROR_CHECK(gpio_config(&button));
    ESP_LOGI(TAG, "bench firmware: all payloads SIMULATED; press BOOT to raise or cancel a possible event");

    int was_down = 0;
    int64_t next_beat = esp_timer_get_time() + HEARTBEAT_US, last_press = -PRESS_LOCKOUT_US;
    for (;;) {
        const int64_t now = esp_timer_get_time();
        const int down = gpio_get_level(BOOT_BUTTON) == 0;
        if (down && !was_down && now - last_press >= PRESS_LOCKOUT_US) {
            last_press = now;
            on_button();
        }
        was_down = down;
        if (now >= next_beat) {
            next_beat = now + HEARTBEAT_US;
            heartbeat();
        }
        vTaskDelay(pdMS_TO_TICKS(POLL_MS));
    }
}
