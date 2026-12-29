const {rimraf} = require('rimraf');

module.exports = function cleanDirectory(directory) {
    return rimraf(directory);
};
