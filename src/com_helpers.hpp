#pragma once

#include <atomic>
#include <functional>
#include <objbase.h>
#include <utility>

namespace aether {

// Zero-dependency COM callback wrapper replacing MSVC WRL::Callback for MinGW-w64.
template <typename Interface, typename... Args>
class ComCallback final : public Interface {
public:
    using Handler = std::function<HRESULT(Args...)>;

    ComCallback(REFIID iid, Handler handler) : iid_(iid), handler_(std::move(handler)), ref_count_(1) {}

    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == iid_) {
            *ppv = static_cast<Interface*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }

    ULONG STDMETHODCALLTYPE AddRef() override {
        return ++ref_count_;
    }

    ULONG STDMETHODCALLTYPE Release() override {
        ULONG count = --ref_count_;
        if (count == 0) {
            delete this;
        }
        return count;
    }

    HRESULT STDMETHODCALLTYPE Invoke(Args... args) override {
        if (handler_) {
            return handler_(args...);
        }
        return S_OK;
    }

private:
    ~ComCallback() = default;
    IID iid_;
    Handler handler_;
    std::atomic<ULONG> ref_count_;
};

template <typename Interface, typename... Args, typename Fn>
Interface* MakeCallback(REFIID iid, Fn&& fn) {
    return new ComCallback<Interface, Args...>(iid, std::forward<Fn>(fn));
}

template <typename T>
struct ComPtr {
    T* ptr = nullptr;

    ComPtr() = default;
    ~ComPtr() { reset(); }

    ComPtr(const ComPtr& other) : ptr(other.ptr) {
        if (ptr) ptr->AddRef();
    }

    ComPtr& operator=(const ComPtr& other) {
        if (this != &other) {
            reset();
            ptr = other.ptr;
            if (ptr) ptr->AddRef();
        }
        return *this;
    }

    ComPtr(ComPtr&& other) noexcept : ptr(other.ptr) {
        other.ptr = nullptr;
    }

    ComPtr& operator=(ComPtr&& other) noexcept {
        if (this != &other) {
            reset();
            ptr = other.ptr;
            other.ptr = nullptr;
        }
        return *this;
    }

    void reset(T* p = nullptr) {
        if (ptr) ptr->Release();
        ptr = p;
    }

    T* get() const { return ptr; }
    T* operator->() const { return ptr; }
    T** put() {
        reset();
        return &ptr;
    }
    explicit operator bool() const { return ptr != nullptr; }
};

} // namespace aether
