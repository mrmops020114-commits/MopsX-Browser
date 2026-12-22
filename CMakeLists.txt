cmake_minimum_required(VERSION 3.20)
project(MopsX LANGUAGES CXX RC)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(WV2_DIR "${CMAKE_CURRENT_SOURCE_DIR}/third_party/webview2/build/native")

add_executable(MopsX WIN32
    src/main.cpp
    resources/mopsx.rc
)

target_include_directories(MopsX PRIVATE
    src
    "${WV2_DIR}/include"
)

target_compile_options(MopsX PRIVATE
    -O3
    -Wall
    -Wextra
    -Wno-unused-parameter
    -municode
    -fstack-protector-strong
    -flto=auto
)

target_link_options(MopsX PRIVATE
    -municode
    -mwindows
    -static
    -static-libgcc
    -static-libstdc++
    -flto=auto
    -Wl,--nxcompat
    -Wl,--dynamicbase
    -Wl,--high-entropy-va
    -s
)

target_link_libraries(MopsX PRIVATE
    ole32
    oleaut32
    uuid
    dwmapi
    shell32
    shlwapi
    gdi32
    user32
    winhttp
    windowscodecs
    comdlg32
)

add_custom_command(TARGET MopsX POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E copy_if_different
        "${WV2_DIR}/x64/WebView2Loader.dll"
        "$<TARGET_FILE_DIR:MopsX>/WebView2Loader.dll"
    COMMAND ${CMAKE_COMMAND} -E copy_directory
        "${CMAKE_CURRENT_SOURCE_DIR}/ui"
        "$<TARGET_FILE_DIR:MopsX>/ui"
)
