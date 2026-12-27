// Native file moves do not overwrite a destination. Stage and verify new JSON
// before moving the committed file aside; on interruption the old file remains
// recoverable. Temporary files are never treated as an empty library.
export function createFileStorage(openFile) {
  const files = key => ({
    current:openFile(key+'.json'),
    staged:openFile(key+'.json.pending'),
    backup:openFile(key+'.json.previous')
  });

  function remove(file) { if (file.exists) file.delete(); }

  function recover(key) {
    const {current,staged,backup} = files(key);
    if (!current.exists && backup.exists) {
      backup.move(current);
    } else if (current.exists && backup.exists && staged.exists) {
      const data = current.textSync();
      if (data !== backup.textSync() && data !== staged.textSync()) {
        // A partial copy on an older device may leave an ambiguous current file.
        // Retain every version and report unavailable storage rather than guess.
        throw new Error('An interrupted storage write could not be recovered safely.');
      }
    }
    const fresh = files(key);
    if (fresh.current.exists && fresh.backup.exists) {
      // Only a readable committed JSON file can supersede a retained backup.
      JSON.parse(fresh.current.textSync());
    }
    remove(fresh.staged);
    remove(fresh.backup);
    return fresh.current;
  }

  return {
    getItem(key) {
      const current = recover(key);
      return current.exists ? current.textSync() : null;
    },
    setItem(key,value) {
      recover(key);
      const {current,staged,backup} = files(key);
      staged.create();
      staged.write(value);
      if (staged.textSync() !== value) throw new Error('Could not verify saved data.');
      if (current.exists) current.move(backup);
      // File.move changes the source handle, so resolve the destination afresh.
      staged.move(files(key).current);
      remove(files(key).backup);
    },
    removeItem(key) {
      const current = recover(key);
      remove(current);
    }
  };
}
