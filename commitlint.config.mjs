// Conventional Commits (FR-016, research R10), checked by the commit-msg hook.
// Two rules are relaxed for this project's phase commit format (skill commit-task):
//   feat(feature-01-…-phase-08-user-story-6): T001-T109 quality gates in ci
//   - the subject starts with task ids (upper-case "T…"), so subject-case is off;
//   - the body's "Done:" checklist quotes task titles (~120 chars), so body lines may be long.
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'header-max-length': [2, 'always', 100],
    'subject-case': [0],
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
  },
};
