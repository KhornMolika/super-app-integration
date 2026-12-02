Pod::Spec.new do |s|
  s.name             = 'FSASuperAppMiniAppNativeSDK'
  s.version          = '1.0.0'
  s.summary          = 'Official iOS Native MiniApp SDK for FSA SuperApp'
  s.description      = 'Provides native Swift protocols, runtime context, and capabilities introspection for Native MiniApps.'
  s.homepage         = 'https://fintechcenterfsa.com'
  s.license          = { :type => 'MIT' }
  s.author           = { 'FinTech Center FSA' => 'dev@fintechcenterfsa.com' }
  s.source           = { :git => 'https://fintechcenterfsa.com/git/fsa-superapp-miniapp-native-sdk.git', :tag => s.version.to_s }

  s.ios.deployment_target = '13.0'
  s.swift_version    = '5.0'
  s.source_files     = 'Sources/FSASuperAppMiniAppNativeSDK/**/*'
end
