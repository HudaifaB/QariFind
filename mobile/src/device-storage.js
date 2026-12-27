import {File, Paths} from 'expo-file-system';
import {createFileStorage} from './file-storage.js';

export const storage = createFileStorage(name => new File(Paths.document,name));
