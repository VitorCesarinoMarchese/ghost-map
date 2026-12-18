#pragma once

#include "nav_state.h"

void rendererInit();
void rendererDrawSplash();
void rendererDrawStandby();
void rendererDrawNav(const NavState& state);
