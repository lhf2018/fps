export const areas = {
  yard:'中央堆场',depot:'分流货道',factory:'废弃工厂',town:'沙漠小镇',city:'霓虹街区',alpine:'雪山基地',
};
export const alternateArea=id=>Object.hasOwn(areas,id) && id!=='yard' && id!=='depot';
