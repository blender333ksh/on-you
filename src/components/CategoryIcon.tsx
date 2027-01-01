import React from 'react';
import {
  Utensils,
  Coffee,
  Camera,
  BedDouble,
  TrainFront,
  Plane,
  MoreHorizontal
} from 'lucide-react';
import type { ScheduleCategory } from '../types/models';

interface CategoryIconProps {
  category: ScheduleCategory;
  className?: string;
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({
  category,
  className = 'h-3 w-3'
}) => {
  switch (category) {
    case 'restaurant':
      return <Utensils className={className} strokeWidth={2.2} />;
    case 'cafe':
      return <Coffee className={className} strokeWidth={2.2} />;
    case 'sightseeing':
      return <Camera className={className} strokeWidth={2.2} />;
    case 'hotel':
      return <BedDouble className={className} strokeWidth={2.2} />;
    case 'transport':
      return <TrainFront className={className} strokeWidth={2.2} />;
    case 'flight':
      return <Plane className={className} strokeWidth={2.2} />;
    case 'etc':
    default:
      return <MoreHorizontal className={className} strokeWidth={2.3} />;
  }
};
