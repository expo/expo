// The React Native image loader has its own Package.swift, and Android has no React Native package.
module.exports = {
  dependency: {
    platforms: {
      ios: { sourceDir: './ios/ImageLoader' },
      android: null,
    },
  },
};
