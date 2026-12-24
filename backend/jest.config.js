/** @type {import('jest').Config} */
const tsJestTransform = ['ts-jest', { tsconfig: '<rootDir>/tsconfig.test.json', diagnostics: false }];

module.exports = {
  testTimeout: 30000,
  projects: [
    {
      displayName: 'unit',
      testEnvironment: 'node',
      roots: ['<rootDir>/tests/unit'],
      setupFiles: ['<rootDir>/tests/setup-env.ts'],
      transform: { '^.+\\.[tj]s$': tsJestTransform },
      transformIgnorePatterns: ['node_modules/(?!(otplib|@otplib|@scure|@noble)/)'],
      moduleFileExtensions: ['ts', 'js', 'json', 'node'],
    },
    {
      displayName: 'functional',
      testEnvironment: 'node',
      roots: ['<rootDir>/tests/functional'],
      setupFiles: ['<rootDir>/tests/setup-env.ts'],
      transform: { '^.+\\.[tj]s$': tsJestTransform },
      transformIgnorePatterns: ['node_modules/(?!(otplib|@otplib|@scure|@noble)/)'],
      moduleFileExtensions: ['ts', 'js', 'json', 'node'],
      maxWorkers: 1,
    },
  ],
  collectCoverageFrom: [
    'src/utils/**/*.ts',
    'src/validators/**/*.ts',
    'src/services/**/*.ts',
    'src/middleware/**/*.ts',
    '!src/**/*.d.ts',
  ],
};
