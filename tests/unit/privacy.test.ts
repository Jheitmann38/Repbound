// Relay 045: the static privacy scan, against inert text fixtures. Nothing here is rendered or requested.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { externalResources } from '../../scripts/privacy-scan.mjs';

test('Q22: external image, frame, media and srcSet URLs are flagged in HTML, JSX and built code', () => {
  for (const bad of [
    '<img src="http://cdn.example/x.png">',
    '<img alt="a" src="https://cdn.example/x.png">',
    '<img src="//cdn.example/x.png">',
    '<img src=//cdn.example/x.png>',
    "<IMG SRC='HTTPS://cdn.example/x.png'>",
    '<iframe title="t" src="https://video.example/embed"></iframe>',
    '<iframe src={"//video.example/embed"} />',
    '<img src={`https://cdn.example/${id}.png`} />',
    '<img srcset="./a.png 1x, https://cdn.example/a.png 2x">',
    '<img srcSet="./a.png 1x, //cdn.example/a.png 2x" src="./a.png" />',
    '<source srcSet={"./a.webp 1x,https://cdn.example/a.webp 2x"} />',
    '<video poster="https://cdn.example/p.jpg"></video>',
    '<object data="https://cdn.example/x.svg"></object>',
    '<image href="https://cdn.example/x.png" />',
    'jsx("img",{alt:"",src:"https://cdn.example/x.png"})',
    'jsx("iframe",{"src":"//video.example/e"})',
    'el.src = "https://cdn.example/x.png"',
    'el.setAttribute("srcset", "a.png 1x, //cdn.example/a.png 2x")',
    'background:url(//cdn.example/x.png)',
  ]) assert.equal(externalResources(bad).length > 0, true, bad);
});

test('Q22: local, data and blob resources, links and namespaces are not flagged', () => {
  for (const ok of [
    '<img src="./icons/icon.svg">',
    '<img src="/Repbound/icons/icon.svg">',
    '<img srcSet="./a.png 1x, ./a@2x.png 2x" src="./a.png" />',
    '<img src="data:image/png;base64,AAAA//BB">',
    '<img src={url} />',
    'img.src = URL.createObjectURL(blob)',
    '<svg xmlns="http://www.w3.org/2000/svg"><use href="#shape"/></svg>',
    '<a href="https://example.org/study">Study</a>',
    'background:url(./x.png)',
    '// see https://example.org for the source: details',
  ]) assert.deepEqual(externalResources(ok), [], ok);
});
