const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Fiber's native adapter uses require('three'); our scene uses ES imports. Resolve both to
// one instance, otherwise Vector3 instanceof checks fail and read-only transforms get assigned.
const threeEntry = require.resolve('three');
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'three') return { type: 'sourceFile', filePath: threeEntry };
  return context.resolveRequest(context, moduleName, platform);
};
module.exports = config;
