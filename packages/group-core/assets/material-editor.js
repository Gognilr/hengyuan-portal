(function ({ components, data, editor, element, plugins }) {
    const { Button, TextareaControl, TextControl } = components;
    const { createElement: el, useState } = element;
    const { useDispatch, useSelect } = data;

    function MaterialDetails() {
        const meta = useSelect((select) => select('core/editor').getEditedPostAttribute('meta') || {}, []);
        const { editPost } = useDispatch('core/editor');
        const [text, setText] = useState(null);
        const [message, setMessage] = useState('');
        const key = '_hg_material_details';

        function apply() {
            try {
                const details = JSON.parse(text || '{}');
                if (!details || Array.isArray(details) || typeof details !== 'object') {
                    throw new Error();
                }
                editPost({ meta: { ...meta, [key]: details } });
                setText(null);
                setMessage('字段已应用到当前编辑，请保存文章。');
            } catch {
                setMessage('请输入有效的 JSON 对象。');
            }
        }

        return el(editor.PluginDocumentSettingPanel, { name: 'hg-material-details', title: '材料结构化字段' },
            el(TextareaControl, {
                label: '产品系列、牌号、指标和资料版本',
                value: text ?? JSON.stringify(meta[key] || {}, null, 2),
                rows: 10,
                onChange: (value) => { setText(value); setMessage(''); },
            }),
            el(Button, { variant: 'secondary', onClick: apply, disabled: text === null }, '应用字段'),
            message && el('p', { role: 'status' }, message)
        );
    }

    function ApplicationProducts() {
        const meta = useSelect((select) => select('core/editor').getEditedPostAttribute('meta') || {}, []);
        const { editPost } = useDispatch('core/editor');
        return el(editor.PluginDocumentSettingPanel, { name: 'hg-application-products', title: '应用关联' },
            el(TextControl, {
                label: '本站产品 ID',
                help: '多个 ID 用英文逗号分隔。',
                value: meta.product_ids || '',
                onChange: (value) => editPost({ meta: { ...meta, product_ids: value } }),
            })
        );
    }

    function ContentFields() {
        const type = useSelect((select) => select('core/editor').getCurrentPostType(), []);
        return el(type === 'hg_product' ? MaterialDetails : ApplicationProducts);
    }

    plugins.registerPlugin('hg-material-editor', { render: ContentFields });
}(window.wp));
