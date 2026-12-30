import { fs } from 'memfs';

const { promises } = fs;
const constants = jest.requireActual('fs').constants;

export { fs, promises, constants };
