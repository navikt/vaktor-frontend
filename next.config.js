/** @type {import('next').NextConfig} */
const nextConfig = {
    reactStrictMode: true,
    output: 'standalone',
    async redirects() {
        return [{ source: '/avstemmingMangler', destination: '/avstemming?visning=ikke-utbetalt', permanent: false }]
    },
}

module.exports = nextConfig
