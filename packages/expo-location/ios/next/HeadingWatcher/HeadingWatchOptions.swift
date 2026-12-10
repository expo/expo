import ExpoModulesCore

struct HeadingWatchOptions: Record {
  @Field var filter: Double?
  @Field var trueHeading: Bool = true
}
