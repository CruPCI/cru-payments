// Runs on staged files only, from the Husky pre-commit hook.
// The globs don't overlap, so two tools never edit the same file at once.
export default {
  // Type checking runs on the whole project from .husky/pre-commit, after this.
  '*.{ts,js,mjs,cjs}': ['eslint --fix', 'prettier --write'],
  '!(*.{ts,js,mjs,cjs})': 'prettier --write --ignore-unknown',
};
