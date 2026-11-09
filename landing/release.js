export const release = {
  productName: "Telinha",
  version: "1.0.0",
  repo: "caiqueazevedo/telinha",
  siteUrl: "https://caiqueazevedo.github.io/telinha/",
};

export const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

export function installerFiles({ productName, version }) {
  return {
    nsis: `${productName}_${version}_x64-setup.exe`,
    msi: `${productName}_${version}_x64_en-US.msi`,
  };
}

export function downloadUrl(file, { repo, version }, hostname) {
  if (LOCAL_HOSTS.includes(hostname)) {
    return `/downloads/${file}`;
  }
  return `https://github.com/${repo}/releases/download/v${version}/${file}`;
}
