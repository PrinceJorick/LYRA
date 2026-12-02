# LYRA pod firmware: BMI270 -> ESP32-S3 -> BLE GATT (protocol v1, docs/BLE_PROTOCOL.md).
cmake_minimum_required(VERSION 3.16)
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(lyra_pod_fw)
