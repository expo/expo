import type {
  ExportedAvailability,
  ExportedEvent,
  ExportedFunction,
  ExportedJSClass,
  ExportedProperty,
  ExportedSurface,
} from 'expo-modules-macros';

/** A type with the `platforms` of every declaration and member left out. */
export type WithoutPlatforms<T> = T extends (infer Element)[]
  ? WithoutPlatforms<Element>[]
  : T extends object
    ? { [K in keyof T as K extends 'platforms' ? never : K]: WithoutPlatforms<T[K]> }
    : T;

/** A surface as the tests write it: the renderers don't read platforms, so they are left out. */
export type SurfaceFixture = WithoutPlatforms<ExportedSurface>;

const IOS: ExportedAvailability = { platforms: [{ name: 'iOS' }] };

/** The surface of the fixture with every declaration and member built for iOS. */
export function withPlatforms(fixture: SurfaceFixture): ExportedSurface {
  const fn = (f: WithoutPlatforms<ExportedFunction>): ExportedFunction => ({ ...f, ...IOS });
  const property = (p: WithoutPlatforms<ExportedProperty>): ExportedProperty => ({ ...p, ...IOS });
  const event = (e: WithoutPlatforms<ExportedEvent>): ExportedEvent => ({ ...e, ...IOS });
  const jsClass = (c: WithoutPlatforms<ExportedJSClass>): ExportedJSClass => ({
    ...c,
    ...IOS,
    initializer: c.initializer && { ...c.initializer, ...IOS },
    functions: c.functions.map(fn),
    properties: c.properties.map(property),
    events: c.events.map(event),
  });
  return {
    enums: fixture.enums.map((e) => ({
      ...e,
      ...IOS,
      cases: e.cases.map((c) => ({ ...c, ...IOS })),
    })),
    records: fixture.records.map((r) => ({
      ...r,
      ...IOS,
      properties: r.properties.map((p) => ({ ...p, ...IOS })),
    })),
    unions: fixture.unions.map((u) => ({
      ...u,
      ...IOS,
      members: u.members.map((m) => ({ ...m, ...IOS })),
    })),
    sharedObjects: fixture.sharedObjects.map(jsClass),
    classes: fixture.classes.map(jsClass),
    modules: fixture.modules.map((m) => ({
      ...m,
      ...IOS,
      functions: m.functions.map(fn),
      properties: m.properties.map(property),
      events: m.events.map(event),
    })),
    views: fixture.views.map((v) => ({
      ...v,
      ...IOS,
      props: v.props?.map((p) => ({ ...p, ...IOS })),
      events: v.events?.map((e) => ({ ...e, ...IOS })),
      functions: v.functions.map(fn),
      properties: v.properties.map(property),
    })),
  };
}

/** A surface without declarations, for the tests to add theirs to. */
export const emptySurface: SurfaceFixture = {
  modules: [],
  sharedObjects: [],
  classes: [],
  records: [],
  enums: [],
  unions: [],
  views: [],
};
