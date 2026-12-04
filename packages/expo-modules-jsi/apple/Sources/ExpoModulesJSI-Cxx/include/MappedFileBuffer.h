// Copyright 2025-present 650 Industries. All rights reserved.

#pragma once
#ifdef __cplusplus

#include <cerrno>
#include <cstring>
#include <fcntl.h>
#include <string>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>
#include <jsi/jsi.h>

namespace expo {

/**
 * A read-only JSI buffer over a file that is mapped into memory.
 * `jsi::FileBuffer` does the same, but React Native does not compile it when it builds from source.
 */
class MappedFileBuffer final : public facebook::jsi::Buffer {
public:
  explicit MappedFileBuffer(const char *path) {
    int fd = ::open(path, O_RDONLY | O_CLOEXEC);
    if (fd == -1) {
      throwError("open", path, errno);
    }
    struct stat info;
    if (::fstat(fd, &info) == -1) {
      int error = errno;
      ::close(fd);
      throwError("read the size of", path, error);
    }
    if (!S_ISREG(info.st_mode)) {
      ::close(fd);
      throw facebook::jsi::JSINativeException(
        std::string("Could not map '") + path + "' because it is not a regular file. " +
        "Pass a file that holds JavaScript source or Hermes bytecode.");
    }
    size_ = static_cast<size_t>(info.st_size);
    // `mmap` rejects a length of 0, so an empty file gets no mapping.
    if (size_ == 0) {
      ::close(fd);
      return;
    }
    void *data = ::mmap(nullptr, size_, PROT_READ, MAP_PRIVATE, fd, 0);
    int error = errno;
    ::close(fd);
    if (data == MAP_FAILED) {
      throwError("map", path, error);
    }
    data_ = static_cast<const uint8_t *>(data);
  }

  MappedFileBuffer(const MappedFileBuffer &) = delete;
  MappedFileBuffer &operator=(const MappedFileBuffer &) = delete;
  MappedFileBuffer(MappedFileBuffer &&) = delete;
  MappedFileBuffer &operator=(MappedFileBuffer &&) = delete;

  ~MappedFileBuffer() override {
    if (data_ != nullptr) {
      ::munmap(const_cast<uint8_t *>(data_), size_);
    }
  }

  [[nodiscard]] size_t size() const override {
    return size_;
  }

  [[nodiscard]] const uint8_t *data() const override {
    return data_ != nullptr ? data_ : reinterpret_cast<const uint8_t *>("");
  }

private:
  [[noreturn]] static void throwError(const char *action, const char *path, int error) {
    throw facebook::jsi::JSINativeException(
      std::string("Could not ") + action + " the file '" + path + "': " + std::strerror(error));
  }

  size_t size_ = 0;
  const uint8_t *data_ = nullptr;
};

} // namespace expo

#endif // __cplusplus
