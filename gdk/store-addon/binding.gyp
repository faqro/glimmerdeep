{
  # GDK_NATIVE_ROOT must point at the Microsoft.GDK.Windows NuGet package's native/<edition>/windows
  # directory, using forward slashes.
  "targets": [
    {
      "target_name": "gdk_store",
      "sources": ["src/gdk_store.cc"],
      "include_dirs": [
        "<!@(node -p \"require('node-addon-api').include\")",
        "<!(node -p \"process.env.GDK_NATIVE_ROOT\")/include"
      ],
      "libraries": [
        "<!(node -p \"process.env.GDK_NATIVE_ROOT\")/lib/x64/xgameruntime.lib"
      ],
      "defines": [
        "NAPI_DISABLE_CPP_EXCEPTIONS",
        "NAPI_VERSION=8",
        "_GAMING_DESKTOP"
      ]
    }
  ]
}
