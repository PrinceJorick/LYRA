idf_component_register(SRCS "main.c" "imu.c" "fuel_gauge.c" "ble_gatt.c" "../../components/lyra_pod/lyra_ble.c"
                       INCLUDE_DIRS "." "../../components/lyra_pod"
                       REQUIRES bt nvs_flash esp_driver_i2c esp_timer)
