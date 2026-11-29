// eslint.config.mjs
import tseslint from 'typescript-eslint';

export default tseslint.config(
    {
        // не линтуем сборочные артефакты и конфиги
        ignores: [
            'dist/**',
            'out/**',
            'node_modules/**',
            'webpack.config.js',
            'eslint.config.mjs',
        ],
    },
    ...tseslint.configs.recommended,
    {
        files: ['src/**/*.ts'],
        rules: {
            // xmlToObject<T> намеренно принимает any — XML слишком разнороден
            '@typescript-eslint/no-explicit-any': 'off',
            // пустой deactivate() — стандартный шаблон VS Code
            '@typescript-eslint/no-empty-function': 'off',
            '@typescript-eslint/no-unused-vars': ['warn', {
                argsIgnorePattern: '^_',
                varsIgnorePattern: '^_',
            }],
        },
    },
);