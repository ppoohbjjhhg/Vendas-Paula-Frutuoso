import { defineConfig, loadEnv } from 'vite';

function isLoopbackHttpUrl(value) {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');
  } catch {
    return false;
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const port = Number(process.env.PORT) || 5173;
  const codespaceName = process.env.CODESPACE_NAME?.trim();
  const codespaceDomain = process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN?.trim();
  const codespaceHost = codespaceName && codespaceDomain
    ? `${codespaceName}-${port}.${codespaceDomain}`
    : null;

  const proxyCandidate = env.VITE_SUPABASE_PROXY_TARGET?.trim() || env.VITE_SUPABASE_URL?.trim();
  const localSupabaseTarget = mode === 'development' && isLoopbackHttpUrl(proxyCandidate)
    ? new URL(proxyCandidate).origin
    : null;

  return {
    root: '.',
    publicDir: 'public',
    build: {
      outDir: 'dist',
    },
    server: {
      host: '0.0.0.0',
      port,
      strictPort: true,
      ...(codespaceHost ? {
        allowedHosts: [codespaceHost],
        hmr: {
          protocol: 'wss',
          host: codespaceHost,
          clientPort: 443,
        },
      } : {}),
      ...(localSupabaseTarget ? {
        proxy: {
          '/_supabase': {
            target: localSupabaseTarget,
            changeOrigin: true,
            ws: true,
            rewrite: (path) => path.replace(/^\/_supabase/, ''),
          },
        },
      } : {}),
    },
  };
});
