class MindMapsController < ApplicationController
  before_action :set_mind_map, only: [:show, :edit, :update, :destroy]

  def index
    @mind_maps = MindMap.order(updated_at: :desc)
  end

  def show
  end

  def new
    @mind_map = MindMap.new
  end

  def create
    @mind_map = MindMap.new(mind_map_params)
    if @mind_map.save
      redirect_to edit_mind_map_path(@mind_map), notice: 'マインドマップを作成しました。'
    else
      render :new
    end
  end

  def edit
  end

  def update
    if @mind_map.update(mind_map_params)
      render json: { status: 'ok', updated_at: @mind_map.updated_at.strftime('%Y/%m/%d %H:%M') }
    else
      render json: { status: 'error', errors: @mind_map.errors.full_messages }, status: 422
    end
  end

  def destroy
    @mind_map.destroy
    redirect_to mind_maps_path, notice: 'マインドマップを削除しました。'
  end

  private

  def set_mind_map
    @mind_map = MindMap.find(params[:id])
  end

  def mind_map_params
    params.require(:mind_map).permit(:title, :nodes_data)
  end
end
