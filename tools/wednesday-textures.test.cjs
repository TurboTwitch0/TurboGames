const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

function engine(limit, webgl2) {
  const file = require.resolve("../library-source/html5-games/clfnfwednesday-infedility.html");
  const source = fs.readFileSync(file, "utf8").match(/<script>([\s\S]*?)<\/script>\s*<script[^>]*src="\.\/wednesday\.js"/)[1];
  const draws = [];
  class Image {
    naturalWidth = 1040;
    naturalHeight = 12432;
  }
  class Context {
    TEXTURE_2D = 3553;
    MAX_TEXTURE_SIZE = 3379;
    getParameter(key) {
      assert.equal(key, this.MAX_TEXTURE_SIZE);
      return limit;
    }
    texImage2D(...args) { return args; }
  }
  const document = {
    createElement(tag) {
      assert.equal(tag, "canvas");
      return { getContext: () => ({ drawImage: (...args) => draws.push(args) }) };
    }
  };
  const window = webgl2 ? { WebGL2RenderingContext: Context } : { WebGLRenderingContext: Context };
  vm.runInNewContext(source, { window, document, HTMLImageElement: Image });
  const gl = new Context();
  const upload = (...rest) => gl.texImage2D(gl.TEXTURE_2D, 0, 6408, ...rest);
  return { gl, upload, draws, image: new Image() };
}

for (const [limit, width, height] of [[8192, 520, 6216], [4096, 260, 3108]]) {
  test("Wednesday's Infidelity fits the complete film-grain sheet within the " + limit + "px limit", () => {
    const { upload, draws, image } = engine(limit, limit === 8192);
    const reserve = upload(1040, 12432, 0, 6408, 5121, null);
    assert.deepEqual(reserve.slice(3, 5), [width, height]);
    const canvas = upload(6408, 5121, image)[5];
    assert.deepEqual([canvas.width, canvas.height], [width, height]);
    assert.deepEqual(draws, [[image, 0, 0, width, height]]);
    assert.equal(image.naturalHeight, 12432);
  });
}

test("The original upload survives on a large GPU and other WebGL signatures pass through", () => {
  const capable = engine(16384, true);
  assert.equal(capable.upload(6408, 5121, capable.image)[5], capable.image);
  assert.deepEqual(capable.draws, []);
  const { gl, upload, draws, image } = engine(8192, true);
  const data = new Uint8Array(4);
  assert.equal(upload(1040, 12432, 0, 6408, 5121, data)[8], data);
  assert.equal(gl.texImage2D(3553, 1, 6408, 6408, 5121, image)[5], image);
  image.naturalHeight = 8192;
  assert.equal(upload(6408, 5121, image)[5], image);
  assert.deepEqual(draws, []);
});
