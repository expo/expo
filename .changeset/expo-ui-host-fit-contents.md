---
'@expo/ui': patch
---

Add a `fitContents` prop to `Host`. A `fitContents` host takes the ideal size of its content, but not more than the space that its React Native parent has free. When the space is smaller, the content lays out in the smaller size, so a button label truncates. When the space grows again, the host grows back. Use it for a control that must hug its content and still fit a narrow row, where `matchContents` lets the content run past its parent.
