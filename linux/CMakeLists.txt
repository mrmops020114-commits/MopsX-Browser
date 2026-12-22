cmake_minimum_required(VERSION 3.18)
project(MopsXLinux LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(PkgConfig REQUIRED)
pkg_check_modules(GTK3 REQUIRED IMPORTED_TARGET gtk+-3.0)
pkg_check_modules(WEBKIT REQUIRED IMPORTED_TARGET webkit2gtk-4.1)
pkg_check_modules(SOUP REQUIRED IMPORTED_TARGET libsoup-3.0)
find_package(Threads REQUIRED)

add_executable(mopsx-browser
    src/main_linux.cpp
)

target_include_directories(mopsx-browser PRIVATE
    "${CMAKE_CURRENT_SOURCE_DIR}/../src"
)

target_compile_options(mopsx-browser PRIVATE
    -O2
    -Wall
    -Wextra
    -Wno-unused-parameter
    -fstack-protector-strong
)

target_link_libraries(mopsx-browser PRIVATE
    PkgConfig::GTK3
    PkgConfig::WEBKIT
    PkgConfig::SOUP
    Threads::Threads
)

include(GNUInstallDirs)

install(TARGETS mopsx-browser
    RUNTIME DESTINATION "${CMAKE_INSTALL_BINDIR}"
)

install(DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}/../ui/"
    DESTINATION "${CMAKE_INSTALL_DATADIR}/mopsx/ui"
    PATTERN "_lg_*" EXCLUDE
)

install(FILES "${CMAKE_CURRENT_SOURCE_DIR}/../ui/mopsx_icon.png"
    DESTINATION "${CMAKE_INSTALL_DATADIR}/icons/hicolor/512x512/apps"
    RENAME "mopsx-browser.png"
)

install(FILES "${CMAKE_CURRENT_SOURCE_DIR}/packaging/mopsx-browser.desktop"
    DESTINATION "${CMAKE_INSTALL_DATADIR}/applications"
)

install(FILES "${CMAKE_CURRENT_SOURCE_DIR}/packaging/io.github.mrmops020114.MopsX.metainfo.xml"
    DESTINATION "${CMAKE_INSTALL_DATADIR}/metainfo"
)
