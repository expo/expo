/**
 * How a pane is shown. Mirrors Compose's `PaneAdaptedValue`.
 * - `expanded`: The pane shows in its own column.
 * - `reflowed`: The pane shows under another pane in the same column. Only the supporting pane of `SupportingPaneScaffold` reflows.
 * - `hidden`: The pane is not visible.
 */
export type PaneAdaptedValue = 'expanded' | 'reflowed' | 'hidden';

/**
 * The visible state of each pane. Mirrors Compose's `ThreePaneScaffoldValue`, keyed by pane role.
 */
export type ThreePaneScaffoldValue<Role extends string> = Record<Role, PaneAdaptedValue>;

/**
 * An entry of the navigator history. Mirrors Compose's `ThreePaneScaffoldDestinationItem`.
 */
export type ThreePaneScaffoldDestinationItem<Role extends string> = {
  /**
   * The pane that is active for this entry.
   */
  pane: Role;
  /**
   * An app-defined key for the content of the pane, for example the ID of the selected item.
   */
  contentKey?: string | null;
};

/**
 * Which entries the navigator removes when it goes back. Mirrors Compose's `BackNavigationBehavior`.
 * - `popLatest`: Removes the latest entry.
 * - `popUntilScaffoldValueChange`: Removes entries until the visible panes change.
 * - `popUntilCurrentDestinationChange`: Removes entries until the active pane changes.
 * - `popUntilContentChange`: Removes entries until the content key or the visible panes change.
 */
export type BackNavigationBehavior =
  | 'popLatest'
  | 'popUntilScaffoldValueChange'
  | 'popUntilCurrentDestinationChange'
  | 'popUntilContentChange';

/**
 * Controls the navigator of a pane scaffold. Mirrors Compose's `ThreePaneScaffoldNavigator`.
 */
export type ThreePaneScaffoldNavigator<Role extends string> = {
  /**
   * Adds an entry to the navigator history. The panes then animate to show it.
   * The promise resolves when the history changes, before the animation ends.
   * Mirrors Compose's `ThreePaneScaffoldNavigator.navigateTo`.
   */
  navigateTo: (pane: Role, contentKey?: string | null) => Promise<void>;
  /**
   * Removes entries from the navigator history. The panes then animate to the previous state.
   * The promise resolves when the history changes, before the animation ends.
   * Mirrors Compose's `ThreePaneScaffoldNavigator.navigateBack`.
   * @param backNavigationBehavior Which entries to remove. Defaults to `popUntilScaffoldValueChange`.
   * @returns A promise that resolves to `false` when there is no entry to go back to. The history then stays the same.
   */
  navigateBack: (backNavigationBehavior?: BackNavigationBehavior) => Promise<boolean>;
};
