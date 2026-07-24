import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

// eslint-config-next exporte deja des tableaux de flat-config natifs (pas des
// presets "eslintrc" a l'ancienne) : on les importe donc directement plutot
// que de passer par FlatCompat, qui provoque une erreur de reference
// circulaire avec cette combinaison eslint-plugin-react / ESLint 9.x.
const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  { ignores: [".next/**", "node_modules/**"] },
];

export default eslintConfig;
