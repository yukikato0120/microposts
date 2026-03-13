Rails.application.routes.draw do
  root to: 'static_pages#home'
  resources :mind_maps
end