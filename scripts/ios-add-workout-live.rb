# Adds the WorkoutLiveExtension target (the workout on the lock screen and in
# the Dynamic Island) to ios/App/App.xcodeproj. Run on the Mac before the
# build (Codemagic: after `cap sync ios`). Safe to run twice: it does nothing
# when the target is already there.
#
#   ruby scripts/ios-add-workout-live.rb
#
# Needs the xcodeproj gem (comes with CocoaPods): gem install xcodeproj

require 'xcodeproj'

ROOT = File.expand_path('..', __dir__)
PROJECT = File.join(ROOT, 'ios/App/App.xcodeproj')
NAME = 'WorkoutLiveExtension'
BUNDLE_ID = 'com.hatovblitafrit.hatovblitafrit.WorkoutLive'
TEAM = 'AG8NCXSNC8'

project = Xcodeproj::Project.open(PROJECT)
if project.targets.any? { |t| t.name == NAME }
  puts "#{NAME}: already in the project"
  exit 0
end

app = project.targets.find { |t| t.name == 'App' } or abort('App target not found')
app_settings = app.build_configurations.first.build_settings

ext = project.new_target(:app_extension, NAME, :ios, '16.2', nil, :swift)

# Sources: the view (its own folder) + the shared attributes / intent from App/.
group = project.main_group.new_group(NAME, NAME)
widget = group.new_reference('WorkoutLiveWidget.swift')
group.new_reference('Info.plist')
shared = project.files.find { |f| f.path == 'WorkoutLiveShared.swift' } or abort('WorkoutLiveShared.swift not in the project')
ext.add_file_references([widget, shared])
ext.add_system_frameworks(%w[WidgetKit SwiftUI ActivityKit AppIntents])

ext.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = BUNDLE_ID
  s['PRODUCT_NAME'] = '$(TARGET_NAME)'
  s['INFOPLIST_FILE'] = "#{NAME}/Info.plist"
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['IPHONEOS_DEPLOYMENT_TARGET'] = '16.2'
  s['SWIFT_VERSION'] = '5.0'
  s['TARGETED_DEVICE_FAMILY'] = '1,2'
  s['SKIP_INSTALL'] = 'YES'
  s['DEVELOPMENT_TEAM'] = TEAM
  s['CODE_SIGN_STYLE'] = 'Automatic'
  s['MARKETING_VERSION'] = app_settings['MARKETING_VERSION']
  s['CURRENT_PROJECT_VERSION'] = app_settings['CURRENT_PROJECT_VERSION']
  s['SWIFT_ACTIVE_COMPILATION_CONDITIONS'] = (c.name == 'Debug' ? 'DEBUG ' : '') + 'WIDGET_EXTENSION'
  s['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
  s['ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME'] = ''
end

# The app builds the extension first and carries it inside (PlugIns/).
app.add_dependency(ext)
embed = app.copy_files_build_phases.find { |p| p.symbol_dst_subfolder_spec == :plug_ins } ||
        app.new_copy_files_build_phase('Embed Foundation Extensions')
embed.symbol_dst_subfolder_spec = :plug_ins
bf = embed.add_file_reference(ext.product_reference, true)
bf.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }

project.save
puts "#{NAME}: added (#{BUNDLE_ID})"
