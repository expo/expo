// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesCore
import SwiftUI

@ViewProps(extending: ExpoUIViewProps.self)
public struct ListForEachProps {
  var deleteEnabled: Bool = false
  var moveEnabled: Bool = false
  var onDelete: (ListForEachDeleteEvent) -> Void
  var onMove: (ListForEachMoveEvent) -> Void
}

@Record
internal struct ListForEachDeleteEvent {
  var indices: [Int] = []
}

@Record
internal struct ListForEachMoveEvent {
  var sourceIndices: [Int] = []
  var destination: Int = 0
}

private struct ObservedListForEachItem: View {
  @ObservedChild var item: NativeChild<DataListForEachItemView>

  var body: some View {
    item.tag(AnyHashable(item.props.itemKey))
  }
}

@ExpoView<ListForEachProps>
public struct ListForEachView: View {
  public var body: some View {
    ForEach(children) { child in
      if let item = child.as(DataListForEachItemView.self) {
        ObservedListForEachItem(item: item)
      } else {
        child
      }
    }
    .onDelete(perform: props.deleteEnabled ? handleDelete : nil)
    .onMove(perform: props.moveEnabled ? handleMove : nil)
    .applyExpoUIViewProps(props.base, appContext: appContext)
  }

  private func handleDelete(at offsets: IndexSet) {
    props.onDelete(ListForEachDeleteEvent(indices: Array(offsets)))
  }

  private func handleMove(from sources: IndexSet, to destination: Int) {
    props.onMove(ListForEachMoveEvent(sourceIndices: Array(sources), destination: destination))
  }
}
