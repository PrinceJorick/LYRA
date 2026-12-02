# LYRA pod BLE bench firmware: the DRAFT GATT server (mlm/docs/BLE_PROTOCOL.md) on an ESP32-S3 with no
# sensors attached. Every payload is marked SIMULATED. Build: idf.py set-target esp32s3 build flash monitor
cmake_minimum_required(VERSION 3.16)
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(lyra_pod_ble)
