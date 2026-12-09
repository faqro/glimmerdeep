// Node-API bridge to the GDK XStore APIs, used by the Microsoft Store (GDK) Electron build to check and
// sell the Expansion Pack durable add-on. No Xbox Live / Xbox services APIs are used.
//
// Exports:
//   isAvailable(): boolean            Gaming Runtime and a store context are ready.
//   initResult: number                HRESULT of runtime initialization (0 on success).
//   hasAddOn(offerToken): Promise<{ hr, owned }>
//   purchase(storeId): Promise<{ hr }>
// HRESULTs are returned as signed 32-bit integers so JavaScript can compare them with known codes.

#include <napi.h>
#include <windows.h>
#include <objbase.h>
#include <XGameRuntime.h>

#include <cstring>
#include <string>
#include <vector>

namespace {

bool g_runtimeInitialized = false;
HRESULT g_initResult = E_FAIL;
XTaskQueueHandle g_queue = nullptr;
XStoreContextHandle g_store = nullptr;

// One in-flight XAsync call whose result resolves a JS promise. XAsync completions arrive on a
// task-queue thread, so the promise is resolved through a thread-safe function.
struct Operation {
  XAsyncBlock async{};
  Napi::Promise::Deferred deferred;
  Napi::ThreadSafeFunction tsfn;
  std::string arg;

  explicit Operation(Napi::Env env) : deferred(Napi::Promise::Deferred::New(env)) {}
};

Operation* BeginOperation(Napi::Env env, const std::string& arg, XAsyncCompletionRoutine* callback) {
  auto* op = new Operation(env);
  op->arg = arg;
  op->tsfn = Napi::ThreadSafeFunction::New(
      env, Napi::Function::New(env, [](const Napi::CallbackInfo&) {}), "gdkStoreOperation", 0, 1);
  op->async.queue = g_queue;
  op->async.context = op;
  op->async.callback = callback;
  return op;
}

template <typename Fill>
void CompleteFromWorker(Operation* op, Fill fill) {
  Napi::ThreadSafeFunction tsfn = op->tsfn;
  tsfn.BlockingCall([op, fill](Napi::Env env, Napi::Function) {
    Napi::Object result = Napi::Object::New(env);
    fill(env, result);
    op->deferred.Resolve(result);
    delete op;
  });
  tsfn.Release();
}

// Used when the call fails to start: no completion callback will ever fire.
void CompleteFromJs(Napi::Env env, Operation* op, HRESULT hr, bool owned) {
  Napi::Object result = Napi::Object::New(env);
  result.Set("hr", Napi::Number::New(env, static_cast<int32_t>(hr)));
  result.Set("owned", Napi::Boolean::New(env, owned));
  op->deferred.Resolve(result);
  op->tsfn.Release();
  delete op;
}

void CALLBACK OnAddOnLicenses(XAsyncBlock* async) {
  auto* op = static_cast<Operation*>(async->context);
  uint32_t count = 0;
  HRESULT hr = XStoreQueryAddOnLicensesResultCount(async, &count);
  bool owned = false;
  if (SUCCEEDED(hr) && count > 0) {
    std::vector<XStoreAddonLicense> licenses(count);
    hr = XStoreQueryAddOnLicensesResult(async, count, licenses.data());
    if (SUCCEEDED(hr)) {
      for (const XStoreAddonLicense& license : licenses) {
        if (license.isActive &&
            std::strncmp(license.inAppOfferToken, op->arg.c_str(), IN_APP_OFFER_TOKEN_MAX_SIZE) == 0) {
          owned = true;
          break;
        }
      }
    }
  }
  CompleteFromWorker(op, [hr, owned](Napi::Env env, Napi::Object result) {
    result.Set("hr", Napi::Number::New(env, static_cast<int32_t>(hr)));
    result.Set("owned", Napi::Boolean::New(env, owned));
  });
}

void CALLBACK OnPurchase(XAsyncBlock* async) {
  auto* op = static_cast<Operation*>(async->context);
  HRESULT hr = XStoreShowPurchaseUIResult(async);
  CompleteFromWorker(op, [hr](Napi::Env env, Napi::Object result) {
    result.Set("hr", Napi::Number::New(env, static_cast<int32_t>(hr)));
  });
}

bool ReadStringArg(const Napi::CallbackInfo& info, std::string* out) {
  if (info.Length() < 1 || !info[0].IsString()) {
    Napi::TypeError::New(info.Env(), "Expected a string argument").ThrowAsJavaScriptException();
    return false;
  }
  *out = info[0].As<Napi::String>().Utf8Value();
  return true;
}

Napi::Value IsAvailable(const Napi::CallbackInfo& info) {
  return Napi::Boolean::New(info.Env(), g_store != nullptr);
}

Napi::Value HasAddOn(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  std::string token;
  if (!ReadStringArg(info, &token)) return env.Undefined();

  Operation* op = BeginOperation(env, token, OnAddOnLicenses);
  Napi::Promise promise = op->deferred.Promise();
  if (g_store == nullptr) {
    CompleteFromJs(env, op, FAILED(g_initResult) ? g_initResult : E_FAIL, false);
    return promise;
  }
  HRESULT hr = XStoreQueryAddOnLicensesAsync(g_store, &op->async);
  if (FAILED(hr)) CompleteFromJs(env, op, hr, false);
  return promise;
}

Napi::Value Purchase(const Napi::CallbackInfo& info) {
  Napi::Env env = info.Env();
  std::string storeId;
  if (!ReadStringArg(info, &storeId)) return env.Undefined();

  Operation* op = BeginOperation(env, storeId, OnPurchase);
  Napi::Promise promise = op->deferred.Promise();
  if (g_store == nullptr) {
    CompleteFromJs(env, op, FAILED(g_initResult) ? g_initResult : E_FAIL, false);
    return promise;
  }
  HRESULT hr = XStoreShowPurchaseUIAsync(g_store, op->arg.c_str(), nullptr, nullptr, &op->async);
  if (FAILED(hr)) CompleteFromJs(env, op, hr, false);
  return promise;
}

void Shutdown() {
  if (g_store != nullptr) XStoreCloseContextHandle(g_store);
  if (g_queue != nullptr) XTaskQueueCloseHandle(g_queue);
  if (g_runtimeInitialized) XGameRuntimeUninitialize();
  g_store = nullptr;
  g_queue = nullptr;
  g_runtimeInitialized = false;
}

Napi::Object Init(Napi::Env env, Napi::Object exports) {
  // Fails when the process has no package identity (e.g. launched outside the installed Store package).
  g_initResult = XGameRuntimeInitialize();
  if (SUCCEEDED(g_initResult)) {
    g_runtimeInitialized = true;
    g_initResult = XTaskQueueCreate(XTaskQueueDispatchMode::ThreadPool, XTaskQueueDispatchMode::ThreadPool, &g_queue);
  }
  if (SUCCEEDED(g_initResult)) {
    g_initResult = XStoreCreateContext(nullptr, &g_store);
  }
  if (FAILED(g_initResult)) Shutdown();
  env.AddCleanupHook(Shutdown);

  exports.Set("initResult", Napi::Number::New(env, static_cast<int32_t>(g_initResult)));
  exports.Set("isAvailable", Napi::Function::New(env, IsAvailable));
  exports.Set("hasAddOn", Napi::Function::New(env, HasAddOn));
  exports.Set("purchase", Napi::Function::New(env, Purchase));
  return exports;
}

}  // namespace

NODE_API_MODULE(gdk_store, Init)
