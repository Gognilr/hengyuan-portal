// 编辑端区块注册：全部为服务端渲染，编辑者只改已定义属性（03/04 的受约束编辑）。
(function (blocks, element, serverSideRender, blockEditor) {
  var el = element.createElement;
  var InspectorControls = blockEditor.InspectorControls;
  var TextControl = wp.components.TextControl;
  var RangeControl = wp.components.RangeControl;

  function makeEdit(name) {
    return function (props) {
      var a = props.attributes;
      var set = props.setAttributes;
      var fields = [];
      Object.keys(a).forEach(function (key) {
        if (typeof a[key] === 'number') {
          fields.push(el(RangeControl, {
            key: key, label: key, value: a[key], min: 1, max: 20,
            onChange: function (v) { var o = {}; o[key] = v; set(o); }
          }));
        } else {
          fields.push(el(TextControl, {
            key: key, label: key, value: a[key] || '',
            onChange: function (v) { var o = {}; o[key] = v; set(o); }
          }));
        }
      });
      return el('div', null,
        el(InspectorControls, null, fields),
        el(serverSideRender, { block: name, attributes: a })
      );
    };
  }

  [
    ['group/hero', '首屏（集团）'],
    ['group/company-profile', '企业形象与概况（集团）'],
    ['group/journal-shelf', '媒体期刊架（集团）'],
    ['group/material-index', '材料与应用索引（集团）'],
    ['group/value-chain', '产业链导览（集团）'],
    ['group/tech-feature', '技术专题（集团）'],
    ['group/product-cats', '产品分类（集团）'],
    ['group/product-list', '产品列表（集团）'],
    ['group/news-list', '新闻列表（集团）'],
    ['group/disclosure-list', '公示披露（集团）'],
    ['group/units', '集团产业（集团）'],
    ['group/international-news', '国际动态（集团）'],
    ['group/price-box', '价格框（集团）'],
    ['group/price-board', '有效报价总览（集团）'],
    ['group/responsibility-list', '社会责任（集团）'],
    ['group/job-list', '在招岗位（集团）'],
    ['group/links', '相关链接（集团）'],
    ['group/lead-form', '线索表单（集团）'],
    ['group/contact-cta', '联系入口（集团）']
  ].forEach(function (pair) {
    blocks.registerBlockType(pair[0], {
      title: pair[1],
      category: 'group',
      edit: makeEdit(pair[0]),
      save: function () { return null; }
    });
  });
})(window.wp.blocks, window.wp.element, window.wp.serverSideRender, window.wp.blockEditor);
