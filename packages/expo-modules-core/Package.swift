// swift-tools-version: 6.2
import PackageDescription

let package = Package(
  name: "expo-modules-core",
  platforms: [
    .iOS("16.4")
  ],
  products: [
    .library(
      name: "ExpoModulesCore",
      targets: ["ExpoModulesCore_common_cpp", "ExpoModulesCore_ios_objc", "ExpoModulesCore"]
    ),
    .library(
      name: "ExpoModulesWorklets",
      targets: ["ExpoModulesWorklets_ios_objc", "ExpoModulesWorklets"]
    ),
    .library(name: "ExpoModulesWorkletsAdapter", targets: ["ExpoModulesWorkletsAdapter"]),
  ],
  targets: [
    .target(
      name: "ExpoModulesCore_common_cpp",
      path: "common/cpp",
      sources: ["fabric"],
      publicHeadersPath: "include"
    ),
    .target(
      name: "ExpoModulesCore_ios_objc",
      dependencies: ["ExpoModulesCore_common_cpp"],
      path: "ios",
      sources: [
        "Core/Modules/CoreModuleHelper.m",
        "Core/Views/SwiftUI/SwiftUIVirtualViewObjC.mm",
        "Core/Views/SwiftUI/SwiftUIVirtualViewObjCDev.mm",
        "DevTools/EXNetworkReporterBodyStore.mm",
        "EXAppDefines.m",
        "Fabric/EXContentOriginRegistry.mm",
        "Fabric/EXHostWrapper.mm",
        "Fabric/ExpoFabricViewObjC.mm",
        "Fabric/v2/ExpoNativeViewObjC.mm",
        "Fabric/v2/ExpoSwiftUIViewObjC.mm",
        "Fabric/v2/NewComponentDescriptor.cpp",
        "Fabric/v2/NewViewEventEmitter.cpp",
        "Fabric/v2/NewViewProps.cpp",
        "Fabric/v2/NewViewShadowNode.cpp",
        "Fabric/v2/ObjCPropsDecoder.mm",
        "Fabric/v2/RawPropsAccess.cpp",
        "Interfaces/Permissions/EXPermissionsMethodsDelegate.m",
        "JS/EXJSUtils.mm",
        "JS/EXOptimizedFunctionUtils.mm",
        "JS/EXReactSchedulerDispatch.mm",
        "JSI/EXJSIConversions.mm",
        "Legacy/EXExportedModule.m",
        "Legacy/EXSingletonModule.m",
        "Legacy/EXUtilities.m",
        "Legacy/ModuleRegistry/EXModuleRegistry.m",
        "Legacy/ModuleRegistryAdapter/EXModuleRegistryAdapter.m",
        "Legacy/ModuleRegistryAdapter/EXModuleRegistryHolderReactModule.m",
        "Legacy/ModuleRegistryProvider/EXModuleRegistryProvider.m",
        "Legacy/Services/EXReactNativeAdapter.mm",
        "Legacy/Services/Permissions/EXPermissionsService.m",
        "Legacy/Services/Permissions/EXReactNativeUserNotificationCenterProxy.m",
        "ReactDelegates/EXReactDelegateWrapper.mm",
        "Utilities/EXImageLoader.m",
      ],
      publicHeadersPath: "include"
    ),
    .target(
      name: "ExpoModulesCore",
      dependencies: ["ExpoModulesCore_ios_objc", "ExpoModulesCore_common_cpp"],
      path: "ios",
      exclude: [
        "Benchmarks",
        "Tests",
        "WorkletsTests",
        "Worklets",
        "WorkletsAdapter",
        "include",
        "Interfaces",
        "JSI",
        "Legacy/ModuleRegistry",
        "Legacy/ModuleRegistryAdapter",
        "Legacy/ModuleRegistryProvider",
        "Legacy/Services",
        "Core/Modules/CoreModuleHelper.m",
        "Core/Views/SwiftUI/SwiftUIVirtualViewObjC.mm",
        "Core/Views/SwiftUI/SwiftUIVirtualViewObjCDev.mm",
        "DevTools/EXNetworkReporterBodyStore.mm",
        "EXAppDefines.m",
        "Fabric/EXContentOriginRegistry.mm",
        "Fabric/EXHostWrapper.mm",
        "Fabric/ExpoFabricViewObjC.mm",
        "Fabric/v2/ExpoNativeViewObjC.mm",
        "Fabric/v2/ExpoSwiftUIViewObjC.mm",
        "Fabric/v2/NewComponentDescriptor.cpp",
        "Fabric/v2/NewViewEventEmitter.cpp",
        "Fabric/v2/NewViewProps.cpp",
        "Fabric/v2/NewViewShadowNode.cpp",
        "Fabric/v2/ObjCPropsDecoder.mm",
        "Fabric/v2/RawPropsAccess.cpp",
        "JS/EXJSUtils.mm",
        "JS/EXOptimizedFunctionUtils.mm",
        "JS/EXReactSchedulerDispatch.mm",
        "Legacy/EXExportedModule.m",
        "Legacy/EXSingletonModule.m",
        "Legacy/EXUtilities.m",
        "ReactDelegates/EXReactDelegateWrapper.mm",
        "Utilities/EXImageLoader.m",
      ]
    ),
    .target(
      name: "ExpoModulesWorklets_ios_objc",
      path: "ios/Worklets",
      exclude: ["Core", "WorkletRuntime.swift"],
      publicHeadersPath: "include"
    ),
    .target(
      name: "ExpoModulesWorklets",
      dependencies: ["ExpoModulesWorklets_ios_objc"],
      path: "ios/Worklets",
      sources: ["Core", "WorkletRuntime.swift"]
    ),
    .target(
      name: "ExpoModulesWorkletsAdapter",
      path: "ios/WorkletsAdapter",
      publicHeadersPath: "include"
    ),
  ],
  swiftLanguageModes: [.v6]
)
