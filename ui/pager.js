// Vue receives numbers only. Keep HR rows, editors and exports in the host application.
import { createApp, h, ref } from 'vue';
import { createVuetify } from 'vuetify';
import { VPagination } from 'vuetify/components/VPagination';

const vuetify = createVuetify({theme:false});
window.SafwatPager = (host, select) => {
  const page = ref(1), length = ref(1);
  const arrow = text => props => h('button', {
    type:'button', disabled:props.disabled, 'aria-label':props['aria-label'], onClick:props.onClick
  }, text);
  const app = createApp({
    render: () => h(VPagination, {
      length:length.value, modelValue:page.value, totalVisible:5,
      'onUpdate:modelValue': select
    }, {prev:arrow('‹'), next:arrow('›')})
  });
  app.use(vuetify);
  app.mount(host);
  return {update(p,n){page.value=p;length.value=n;}, destroy(){app.unmount();}};
};
