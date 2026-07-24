/** @type {import('next').NextConfig} */
const nextConfig = {
  // Indispensable pour l'image Docker : produit un dossier .next/standalone
  // autoportant (serveur Node minimal + seules les dependances realmente
  // utilisees), qu'on copie seul dans l'image runtime (voir Dockerfile).
  // Sans cette option, l'image devrait embarquer tout node_modules.
  output: "standalone",
  reactStrictMode: true,
};

module.exports = nextConfig;
