#pragma once

// Swift Package Manager builds cannot pass preprocessor flags, so define it before OpenGLES.
#ifndef GLES_SILENCE_DEPRECATION
#define GLES_SILENCE_DEPRECATION 1
#endif

#ifdef __ANDROID__

#include <GLES3/gl3.h>
#include <GLES3/gl3ext.h>

#endif
#ifdef __APPLE__
#ifdef __OBJC__
#include <OpenGLES/EAGL.h>
#endif
#include <OpenGLES/ES3/gl.h>
#include <OpenGLES/ES3/glext.h>
#endif

#include <jsi/jsi.h>

#include <functional>
#include <mutex>
#include <string>
#include <unordered_map>
#include <vector>
