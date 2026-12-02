/* NimBLE GATT server for protocol v1 (docs/BLE_PROTOCOL.md). One connection at a time; advertising resumes on
 * disconnect. Streaming stops whenever the phone disconnects or unsubscribes from telemetry. */
#include <string.h>

#include "esp_log.h"
#include "host/ble_hs.h"
#include "nimble/nimble_port.h"
#include "nimble/nimble_port_freertos.h"
#include "services/gap/ble_svc_gap.h"
#include "services/gatt/ble_svc_gatt.h"

#include "lyra_fw.h"

#define APP_ERR_MALFORMED 0x80  /* ATT application error: payload rejected, nothing applied */
#define APP_ERR_MTU_TOO_SMALL 0x81

static const char *TAG = "ble";

/* 28b7XXXX-8eb8-490a-aaa2-b981ca09340c, little-endian byte order as NimBLE expects. */
#define LYRA_UUID(n) BLE_UUID128_INIT(0x0c, 0x34, 0x09, 0xca, 0x81, 0xb9, 0xa2, 0xaa, 0x0a, 0x49, 0xb8, 0x8e, (n), 0x00, 0xb7, 0x28)
static const ble_uuid128_t UUID_SERVICE = LYRA_UUID(0x01), UUID_STATUS = LYRA_UUID(0x02), UUID_EVENT = LYRA_UUID(0x03),
                           UUID_CONFIG = LYRA_UUID(0x04), UUID_COMMAND = LYRA_UUID(0x05), UUID_INFO = LYRA_UUID(0x06),
                           UUID_IMU = LYRA_UUID(0x07);

static uint16_t h_status, h_event, h_config, h_command, h_info, h_imu;
static uint16_t s_conn = BLE_HS_CONN_HANDLE_NONE;
static uint16_t s_mtu = 23;
static volatile bool s_sub_imu, s_sub_status, s_streaming; /* written by the host task, read by the imu task */
static uint8_t s_addr_type;
static char s_name[16];

static uint8_t s_info[LYRA_BLE_DEVICE_INFO_LEN];
static uint8_t s_status[LYRA_BLE_DEVICE_STATUS_LEN];
static uint8_t s_event[LYRA_BLE_EVENT_STATUS_LEN];
static uint8_t s_config[LYRA_BLE_DEVICE_CONFIG_LEN] = {LYRA_BLE_VERSION, LYRA_ORIGIN_HARDWARE, 50, 0, 25, 0xa0, 0x0f, 0xd0, 0x07, 10};

static void advertise(void);

static int read_bytes(struct ble_gatt_access_ctxt *ctxt, const uint8_t *b, int len) {
    return os_mbuf_append(ctxt->om, b, len) == 0 ? 0 : BLE_ATT_ERR_INSUFFICIENT_RES;
}

static int write_bytes(struct ble_gatt_access_ctxt *ctxt, uint8_t *buf, uint16_t cap, uint16_t *len) {
    if (OS_MBUF_PKTLEN(ctxt->om) > cap) return BLE_ATT_ERR_INVALID_ATTR_VALUE_LEN;
    return ble_hs_mbuf_to_flat(ctxt->om, buf, cap, len) == 0 ? 0 : BLE_ATT_ERR_UNLIKELY;
}

static void set_streaming(bool on) {
    if (on != s_streaming) ESP_LOGI(TAG, "telemetry stream %s", on ? "started" : "stopped");
    s_streaming = on;
    imu_stream(on);
}

static int on_access(uint16_t conn, uint16_t attr, struct ble_gatt_access_ctxt *ctxt, void *arg) {
    uint8_t buf[LYRA_BLE_DEVICE_CONFIG_LEN];
    uint16_t len = 0;
    if (ctxt->op == BLE_GATT_ACCESS_OP_READ_CHR) {
        if (attr == h_info) return read_bytes(ctxt, s_info, sizeof s_info);
        if (attr == h_status) return read_bytes(ctxt, s_status, sizeof s_status);
        if (attr == h_event) return read_bytes(ctxt, s_event, sizeof s_event);
        if (attr == h_config) return read_bytes(ctxt, s_config, sizeof s_config);
        return BLE_ATT_ERR_READ_NOT_PERMITTED;
    }
    if (ctxt->op != BLE_GATT_ACCESS_OP_WRITE_CHR) return BLE_ATT_ERR_UNLIKELY;
    int rc = write_bytes(ctxt, buf, sizeof buf, &len);
    if (rc != 0) return rc;
    if (attr == h_config) {
        lyra_ble_config cfg;
        if (lyra_ble_unpack_device_config(buf, len, &cfg) != 0) return APP_ERR_MALFORMED;
        /* v1: only countdown_s is applied; rates and window length are fixed by the trained model. */
        s_config[9] = cfg.countdown_s;
        return 0;
    }
    if (attr == h_command) {
        lyra_ble_command cmd;
        if (lyra_ble_unpack_phone_command(buf, len, &cmd) != 0) return APP_ERR_MALFORMED;
        if (cmd.command == LYRA_COMMAND_START_IMU_STREAM) {
            if (ble_max_samples_per_packet() == 0) return APP_ERR_MTU_TOO_SMALL;
            set_streaming(true);
        } else if (cmd.command == LYRA_COMMAND_STOP_IMU_STREAM) {
            set_streaming(false);
        }
        /* CANCEL_EVENT: this firmware runs no detector, so there is never a current event to cancel (ignored). */
        return 0;
    }
    return BLE_ATT_ERR_WRITE_NOT_PERMITTED;
}

static const struct ble_gatt_svc_def SERVICES[] = {
    {
        .type = BLE_GATT_SVC_TYPE_PRIMARY,
        .uuid = &UUID_SERVICE.u,
        .characteristics = (struct ble_gatt_chr_def[]){
            {.uuid = &UUID_STATUS.u, .access_cb = on_access, .val_handle = &h_status, .flags = BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_NOTIFY},
            {.uuid = &UUID_EVENT.u, .access_cb = on_access, .val_handle = &h_event, .flags = BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_INDICATE},
            {.uuid = &UUID_CONFIG.u, .access_cb = on_access, .val_handle = &h_config, .flags = BLE_GATT_CHR_F_READ | BLE_GATT_CHR_F_WRITE},
            {.uuid = &UUID_COMMAND.u, .access_cb = on_access, .val_handle = &h_command, .flags = BLE_GATT_CHR_F_WRITE},
            {.uuid = &UUID_INFO.u, .access_cb = on_access, .val_handle = &h_info, .flags = BLE_GATT_CHR_F_READ},
            {.uuid = &UUID_IMU.u, .access_cb = on_access, .val_handle = &h_imu, .flags = BLE_GATT_CHR_F_NOTIFY},
            {0},
        },
    },
    {0},
};

static int on_gap(struct ble_gap_event *ev, void *arg) {
    switch (ev->type) {
    case BLE_GAP_EVENT_CONNECT:
        ESP_LOGI(TAG, "connect %s (status %d)", ev->connect.status == 0 ? "ok" : "failed", ev->connect.status);
        if (ev->connect.status == 0) {
            s_conn = ev->connect.conn_handle;
            s_mtu = 23;
        } else {
            advertise();
        }
        break;
    case BLE_GAP_EVENT_DISCONNECT:
        ESP_LOGI(TAG, "disconnect (reason 0x%x)", ev->disconnect.reason);
        s_conn = BLE_HS_CONN_HANDLE_NONE;
        s_sub_imu = s_sub_status = false;
        set_streaming(false);
        advertise();
        break;
    case BLE_GAP_EVENT_ADV_COMPLETE:
        advertise();
        break;
    case BLE_GAP_EVENT_SUBSCRIBE:
        if (ev->subscribe.attr_handle == h_imu) {
            s_sub_imu = ev->subscribe.cur_notify;
            if (!s_sub_imu) set_streaming(false);
        } else if (ev->subscribe.attr_handle == h_status) {
            s_sub_status = ev->subscribe.cur_notify;
        }
        break;
    case BLE_GAP_EVENT_MTU:
        s_mtu = ev->mtu.value;
        ESP_LOGI(TAG, "ATT MTU %u: %u samples per telemetry packet", s_mtu, ble_max_samples_per_packet());
        break;
    default:
        break;
    }
    return 0;
}

static void advertise(void) {
    struct ble_hs_adv_fields adv = {0}, rsp = {0};
    adv.flags = BLE_HS_ADV_F_DISC_GEN | BLE_HS_ADV_F_BREDR_UNSUP;
    adv.uuids128 = &UUID_SERVICE;
    adv.num_uuids128 = 1;
    adv.uuids128_is_complete = 1;
    rsp.name = (const uint8_t *)s_name;
    rsp.name_len = strlen(s_name);
    rsp.name_is_complete = 1;
    struct ble_gap_adv_params params = {.conn_mode = BLE_GAP_CONN_MODE_UND, .disc_mode = BLE_GAP_DISC_MODE_GEN};
    int rc = ble_gap_adv_set_fields(&adv);
    if (rc == 0) rc = ble_gap_adv_rsp_set_fields(&rsp);
    if (rc == 0) rc = ble_gap_adv_start(s_addr_type, NULL, BLE_HS_FOREVER, &params, on_gap, NULL);
    if (rc != 0 && rc != BLE_HS_EALREADY) ESP_LOGE(TAG, "advertising failed: %d", rc);
    else ESP_LOGI(TAG, "advertising as %s", s_name);
}

static void on_sync(void) {
    if (ble_hs_id_infer_auto(0, &s_addr_type) != 0) {
        ESP_LOGE(TAG, "no BLE address");
        return;
    }
    advertise();
}

static void on_reset(int reason) { ESP_LOGW(TAG, "BLE host reset (reason %d)", reason); }

static void host_task(void *arg) {
    nimble_port_run();
    nimble_port_freertos_deinit();
}

void ble_start(uint32_t device_id, uint8_t sensor_flags) {
    snprintf(s_name, sizeof s_name, "LYRA-%04X", (unsigned)(device_id & 0xFFFF));
    lyra_ble_pack_device_info(s_info, LYRA_ORIGIN_HARDWARE, LYRA_FW_MAJOR, LYRA_FW_MINOR, LYRA_FW_PATCH, CONFIG_LYRA_HW_REV,
                              device_id, LYRA_IMU_ODR_HZ, LYRA_ACCEL_RANGE_G, LYRA_GYRO_RANGE_DPS, sensor_flags);
    ESP_ERROR_CHECK(nimble_port_init());
    ble_hs_cfg.sync_cb = on_sync;
    ble_hs_cfg.reset_cb = on_reset;
    ble_svc_gap_init();
    ble_svc_gatt_init();
    ESP_ERROR_CHECK(ble_gatts_count_cfg(SERVICES));
    ESP_ERROR_CHECK(ble_gatts_add_svcs(SERVICES));
    ble_svc_gap_device_name_set(s_name);
    nimble_port_freertos_init(host_task);
}

bool ble_streaming(void) { return s_streaming; }

uint16_t ble_max_samples_per_packet(void) {
    const int room = (int)s_mtu - 3 - LYRA_BLE_IMU_HEADER_LEN;
    const int n = room / LYRA_BLE_IMU_SAMPLE_LEN;
    return n < 0 ? 0 : n > 5 ? 5 : (uint16_t)n; /* 5 samples = one packet every 200 ms at 25 Hz */
}

static bool notify(uint16_t handle, const uint8_t *b, int len) {
    if (s_conn == BLE_HS_CONN_HANDLE_NONE) return false;
    struct os_mbuf *om = ble_hs_mbuf_from_flat(b, len);
    return om != NULL && ble_gatts_notify_custom(s_conn, handle, om) == 0; /* the stack frees om either way */
}

bool ble_send_imu(const uint8_t *packet, int len) { return s_streaming && s_sub_imu && notify(h_imu, packet, len); }

void ble_send_status(const uint8_t status[LYRA_BLE_DEVICE_STATUS_LEN]) {
    memcpy(s_status, status, sizeof s_status);
    if (s_sub_status) notify(h_status, s_status, sizeof s_status);
}

void ble_set_event_status(const uint8_t event[LYRA_BLE_EVENT_STATUS_LEN]) { memcpy(s_event, event, sizeof s_event); }
