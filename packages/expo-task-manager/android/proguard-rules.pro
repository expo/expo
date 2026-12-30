-keep class expo.modules.taskmanager.** {*;}

# TaskService creates task consumers by reflection from their stored class name
# (Class.forName + getDeclaredConstructor(Context, TaskManagerUtilsInterface)),
# and reads the static VERSION field the same way. Keep every consumer's name
# and constructor so R8 cannot rename or strip them, whichever package the
# consumer lives in (e.g. expo-location/next consumers are outside the legacy
# expo.modules.location.taskConsumers package).
-keep class * extends expo.modules.interfaces.taskManager.TaskConsumer {
  public <init>(android.content.Context, expo.modules.interfaces.taskManager.TaskManagerUtilsInterface);
  public static int VERSION;
}
