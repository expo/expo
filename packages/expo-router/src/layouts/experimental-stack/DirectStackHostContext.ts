import { createContext } from 'react';

// `true` when the parent native view, such as `Split.Column`, needs the stack host as its direct child.
// `ExperimentalStackView` then renders no wrapper view around the host.
export const DirectStackHostContext = createContext(false);
