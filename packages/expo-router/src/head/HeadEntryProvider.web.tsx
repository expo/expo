// Browser Head uses the metadata library's default DOM context. The server
// renderer supplies a separate request-scoped provider when collecting tags.
export { Fragment as HeadEntryProvider } from 'react';
