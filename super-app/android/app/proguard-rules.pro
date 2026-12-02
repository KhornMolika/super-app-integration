# Native SDK mini apps: the universal launcher (MainActivity) finds each vendor's
# entry object by class name at run time, so R8 must keep those objects, their
# INSTANCE field and their methods, plus the contract itself.
-keep interface com.fsasuperapp.miniapp.native_sdk.FSAMiniAppNativeEntry { *; }
-keep class * implements com.fsasuperapp.miniapp.native_sdk.FSAMiniAppNativeEntry { *; }
