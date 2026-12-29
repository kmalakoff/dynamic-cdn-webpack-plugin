const webpack = require('webpack');

module.exports = async function runWebpack(config) {
    config.mode ||= 'development';

    return new Promise((resolve, reject) => {
        webpack(config).run((error, stats) => {
            if (error) return reject(error);

            // Only the first error is reported
            if (stats.compilation.errors.length > 0) return reject(stats.compilation.errors[0]);

            resolve(stats);
        });
    });
};
