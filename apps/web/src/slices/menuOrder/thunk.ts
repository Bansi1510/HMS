import { apiThunk } from '../../store/helpers';
import { menuOrderService } from '../../service/menuOrder.service';

export const fetchMenuOrder = apiThunk('menuOrder/fetch', () => menuOrderService.get());
export const saveMenuOrder = apiThunk('menuOrder/save', (items: any[]) =>
  menuOrderService.save(items),
);
