const path = require('path');
const process = require('process');
const {execFileSync} = require('child_process');
const {fs} = require('mz');
const {rimraf} = require('rimraf');
const t = require('tap');

const root = path.resolve(__dirname, '..');
const scratch = path.resolve(root, '.tmp', `yarn-pnp-${process.pid}`);
const yarn = ['--yes', '@yarnpkg/cli-dist@4.19.0'];
const env = {...process.env, YARN_ENABLE_TELEMETRY: '0', YARN_ENABLE_IMMUTABLE_INSTALLS: '0'};

// On Windows, npm and npx are .cmd files that only a shell can start.
const run = (command, arguments_, cwd) => execFileSync(command, arguments_, {
    cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' && command !== process.execPath,
});

// Strict Plug'n'Play: a package can only require what it declares, with no fallback to the project's dependencies.
async function createProject(name, {withHtmlWebpackPlugin}) {
    const project = path.resolve(scratch, name);
    await fs.mkdir(project, {recursive: true});

    const tarball = run('npm', ['pack', '--silent', '--pack-destination', scratch], root).trim().split('\n').pop();

    const dependencies = {
        '@effortlessmotion/dynamic-cdn-webpack-plugin': `file:${path.resolve(scratch, tarball)}`,
        react: '18.3.1',
        webpack: require('webpack/package.json').version,
    };
    if (withHtmlWebpackPlugin) dependencies['html-webpack-plugin'] = require('html-webpack-plugin/package.json').version;

    await fs.writeFile(path.resolve(project, 'package.json'), JSON.stringify({name, private: true, dependencies}));
    await fs.writeFile(path.resolve(project, '.yarnrc.yml'), 'nodeLinker: pnp\nenableGlobalCache: false\nnpmMinimalAgeGate: 0\npnpFallbackMode: none\n');
    await fs.writeFile(path.resolve(project, 'yarn.lock'), '');
    await fs.writeFile(path.resolve(project, 'index.js'), 'import React from \'react\';\n\nconsole.log(React);\n');
    await fs.writeFile(path.resolve(project, 'build.js'), `
const path = require('path');
const webpack = require('webpack');
const DynamicCdnWebpackPlugin = require('@effortlessmotion/dynamic-cdn-webpack-plugin');

const plugins = [new DynamicCdnWebpackPlugin()];
if (${withHtmlWebpackPlugin}) {
    const HtmlWebpackPlugin = require('html-webpack-plugin');
    plugins.push(new HtmlWebpackPlugin());
}

webpack({
    mode: 'development',
    context: __dirname,
    entry: {app: './index.js'},
    output: {path: path.resolve(__dirname, 'dist'), publicPath: '/'},
    plugins
}).run((error, stats) => {
    if (error || stats.hasErrors()) {
        console.error(error || stats.toString());
        process.exit(1);
    }
});
`);

    run('npx', [...yarn, 'install'], project);
    // The same preload `yarn node` sets up, with forward slashes because Node's NODE_OPTIONS parsing drops Windows backslashes.
    run(process.execPath, ['--require', path.resolve(project, '.pnp.cjs').replaceAll('\\', '/'), 'build.js'], project);
    return project;
}

t.test('Yarn Plug\'n\'Play', async t => {
    t.setTimeout(0);
    t.teardown(() => rimraf(scratch));
    await rimraf(scratch);

    await t.test('with html-webpack-plugin', async t => {
        const project = await createProject('with-html', {withHtmlWebpackPlugin: true});

        const indexFile = await fs.readFile(path.resolve(project, 'dist/index.html'), {encoding: 'utf8'});
        t.ok(indexFile.includes('src="/app.js"'));
        t.ok(indexFile.includes('src="https://unpkg.com/react@18.3.1/umd/react.development.js"'));
    });

    await t.test('without html-webpack-plugin', async t => {
        const project = await createProject('without-html', {withHtmlWebpackPlugin: false});

        t.ok(await fs.exists(path.resolve(project, 'dist/app.js')));
    });
});
