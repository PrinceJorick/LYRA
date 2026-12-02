idf_component_register(SRCS "main.c" "../../components/lyra_pod/lyra_ble.c"
                       INCLUDE_DIRS "." "../../components/lyra_pod"
                       PRIV_REQUIRES bt nvs_flash esp_driver_gpio esp_timer)
