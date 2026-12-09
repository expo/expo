---
'@expo/cli': major
---

Custom resolvers no longer get `context.redirectModulePath` and `context.doesFileExist`, which Metro 0.88 removed from the resolution context. Use `context.fileSystemLookup` to check whether a file exists. Instead of calling `redirectModulePath`, delegate to `context.resolveRequest`, which applies `"browser"` field redirections and returns `{ type: 'empty' }` for a module redirected to `false`.
